import mongoose from 'mongoose'
import logger from '../config/logger.js'
import { buildPaginationResponse, getPagination } from '../helpers/pagination.js'
import Business from '../models/business.model.js'
import JobApplication from '../models/job-application.model.js'
import Job from '../models/job.model.js'
import User from '../models/user.model.js'
import { isBusinessOwner } from '../services/business.service.js'
import { isJobOwner } from '../services/job.service.js'
import { sendPushToUser } from '../services/notification.service.js'
import { createResumeLink, removeResumeIfUnused, toResumeInfo } from '../services/resume.service.js'
import { BUSINESS_STATUS, isAdmin, NOTIFICATION_TYPES, searchRegex } from '../utils/index.js'

export const createJob = async (req, res, next) => {
    try {

        const { body, decoded } = req
        const { business, title, description, employment_type, workplace_type, location } = body

        const business_doc = await Business.findById(business)

        if (!business_doc) {
            return res.status(404).json({
                success: false,
                message: 'Business not found.',
            })
        }

        if (!isBusinessOwner(business_doc, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        if (business_doc.status !== BUSINESS_STATUS.APPROVED || !business_doc.active) {
            return res.status(400).json({
                success: false,
                message: 'Business must be approved and active to post jobs.',
            })
        }

        let job = new Job({
            business,
            title,
            description,
            employment_type,
            workplace_type,
            location,
        })

        await job.save()
        job = job.toObject()

        logger.info(`Job created: ${job.title}`)

        return res.status(201).json({
            success: true,
            message: 'Job created successfully.',
            data: job,
        })

    } catch (error) {
        logger.error(`Create Job Error: ${error.message}`)
        next(error)
    }
}

// Turns "a,b" or ["a", "b"] into ["a", "b"], dropping empty values.
const toList = (value) => {
    if (value === undefined || value === null || value === '') return []
    const values = Array.isArray(value) ? value : String(value).split(',')
    return values.map((item) => String(item).trim()).filter(Boolean)
}

// Sort orders for the member job list (?sort=...). Unknown or missing values use "newest".
// "top_rated_employers" orders by the job's business rating (see getJobs).
const JOB_SORTS = {
    newest: { createdAt: -1 },
    title: { title: 1, _id: 1 },
}

export const getJobs = async (req, res, next) => {
    try {

        const { query, decoded } = req
        const { business, employment_type, workplace_type, search, listed, category, sort } = query
        const { skip, limit, page, page_size } = getPagination(query)

        const filter = {
            closed: false,
        }

        // employment_type, workplace_type and category accept several values, comma separated
        // (e.g. employment_type=full_time,casual); a job matches if it has any of them.
        const employment_types = toList(employment_type)
        const workplace_types = toList(workplace_type)
        const categories = toList(category)

        if (employment_types.length) filter.employment_type = { $in: employment_types }
        if (workplace_types.length) filter.workplace_type = { $in: workplace_types }
        // search matches the job title or the business name (applied below, once the businesses are known)
        const search_text = typeof search === 'string' ? search.trim() : ''

        // listed = number of days, e.g. 1, 3, 7 or 14: only jobs posted within that window
        const listed_days = parseInt(listed)
        if (listed_days > 0) filter.createdAt = { $gte: new Date(Date.now() - listed_days * 24 * 60 * 60 * 1000) }

        // category = business category ids: only jobs from businesses in those categories
        const category_ids = categories.filter((id) => mongoose.isValidObjectId(id))

        if (categories.length && !category_ids.length) {
            return res.status(200).json({
                success: true,
                message: 'Jobs fetched successfully.',
                ...buildPaginationResponse([], 0, page, page_size),
            })
        }

        const category_filter = category_ids.length ? { category: { $in: category_ids } } : {}

        const owned_business_ids = await Business.find({ user: decoded.id }).distinct('_id')

        if (business) {

            const is_own_business = owned_business_ids.some((owned_id) => owned_id.toString() === business)

            if (is_own_business) {
                return res.status(200).json({
                    success: true,
                    message: 'Jobs fetched successfully.',
                    ...buildPaginationResponse([], 0, page, page_size),
                })
            }

            const business_exists = await Business.exists({ _id: business, status: BUSINESS_STATUS.APPROVED, active: true, ...category_filter })

            if (!business_exists) {
                return res.status(200).json({
                    success: true,
                    message: 'Jobs fetched successfully.',
                    ...buildPaginationResponse([], 0, page, page_size),
                })
            }

            filter.business = business

        } else {

            const approved_business_ids = await Business.find({
                status: BUSINESS_STATUS.APPROVED,
                active: true,
                _id: { $nin: owned_business_ids },
                ...category_filter,
            }).distinct('_id')
            filter.business = { $in: approved_business_ids }

        }

        if (search_text) {
            const search_regex = searchRegex(search_text)
            const name_matched_business_ids = await Business.find({ name: search_regex }).distinct('_id')

            filter.$or = [
                { title: search_regex },
                { business: { $in: name_matched_business_ids } },
            ]
        }

        const job_fields = 'title employment_type workplace_type location business createdAt'

        let jobs

        if (sort === 'top_rated_employers') {

            // Order by the business's rating (then review count, then newest) in the database,
            // so paging still works, then load the page's jobs in that order.
            const match = { ...filter }
            if (typeof match.business === 'string') match.business = new mongoose.Types.ObjectId(match.business)

            const pipeline = [
                { $match: match },
                {
                    $lookup: {
                        from: Business.collection.name,
                        localField: 'business',
                        foreignField: '_id',
                        as: 'employer',
                    },
                },
                {
                    $addFields: {
                        employer_rating: { $ifNull: [{ $arrayElemAt: ['$employer.average_rating', 0] }, 0] },
                        employer_reviews: { $ifNull: [{ $arrayElemAt: ['$employer.review_count', 0] }, 0] },
                    },
                },
                { $sort: { employer_rating: -1, employer_reviews: -1, createdAt: -1, _id: -1 } },
            ]

            if (skip !== null && limit !== null) pipeline.push({ $skip: skip }, { $limit: limit })
            pipeline.push({ $project: { _id: 1 } })

            const ordered_ids = (await Job.aggregate(pipeline)).map((item) => item._id)

            const found = await Job.find({ _id: { $in: ordered_ids } })
                .select(job_fields)
                .populate('business', 'name logo')
                .lean({ virtuals: true })

            const found_by_id = new Map(found.map((job) => [String(job._id), job]))
            jobs = ordered_ids.map((id) => found_by_id.get(String(id))).filter(Boolean)

        } else {

            const job_query = Job.find(filter)
                .select(job_fields)
                .populate('business', 'name logo')
                .sort(JOB_SORTS[sort] || JOB_SORTS.newest)

            if (sort === 'title') job_query.collation({ locale: 'en', strength: 2 })

            if (skip !== null && limit !== null) {
                job_query.skip(skip).limit(limit)
            }

            jobs = await job_query.lean({ virtuals: true })

        }

        const total = await Job.countDocuments(filter)

        const job_ids = jobs.map((job) => job._id)
        const applied_job_ids = job_ids.length
            ? await JobApplication.find({
                job: { $in: job_ids },
                applicant: decoded.id,
            }).distinct('job')
            : []

        const applied_job_id_set = new Set(applied_job_ids.map((job_id) => job_id.toString()))

        const data = jobs.map((job) => ({
            ...job,
            applied: applied_job_id_set.has(job._id.toString()),
        }))

        return res.status(200).json({
            success: true,
            message: 'Jobs fetched successfully.',
            ...buildPaginationResponse(data, total, page, page_size),
        })

    } catch (error) {
        logger.error(`Get Jobs Error: ${error.message}`)
        next(error)
    }
}

export const getMyJobs = async (req, res, next) => {
    try {

        const { decoded, query } = req
        const { business, employment_type, workplace_type, closed, search } = query
        const { skip, limit, page, page_size } = getPagination(query)

        const owned_business_ids = await Business.find({ user: decoded.id }).distinct('_id')

        const filter = { business: { $in: owned_business_ids } }

        if (business) {

            if (!owned_business_ids.some((owned_id) => owned_id.toString() === business)) {
                return res.status(403).json({
                    success: false,
                    message: 'Unauthorized.',
                })
            }

            filter.business = business

        }

        if (employment_type) filter.employment_type = employment_type
        if (workplace_type) filter.workplace_type = workplace_type
        if (closed !== undefined) filter.closed = closed
        if (search) filter.title = searchRegex(search)

        const job_query = Job.find(filter)
            .select('title description employment_type workplace_type location business closed createdAt')
            .populate('business', 'name logo')
            .sort({ createdAt: -1 })

        if (skip !== null && limit !== null) {
            job_query.skip(skip).limit(limit)
        }

        const [jobs, total] = await Promise.all([
            job_query.lean({ virtuals: true }),
            Job.countDocuments(filter),
        ])

        return res.status(200).json({
            success: true,
            message: 'My jobs fetched successfully.',
            ...buildPaginationResponse(jobs, total, page, page_size),
        })

    } catch (error) {
        logger.error(`Get My Jobs Error: ${error.message}`)
        next(error)
    }
}

export const getJobById = async (req, res, next) => {
    try {

        const { decoded, params, query } = req
        const { id } = params
        const show_similar_jobs = String(query.show_similar_jobs).toLowerCase() === 'true'

        const job = await Job.findById(id)
            .populate({
                path: 'business',
                select: 'name slug logo image phone dialing_code email address description category status active user',
                populate: {
                    path: 'category',
                    select: 'name',
                },
            })
            .lean({ virtuals: true })

        if (!job) {
            return res.status(404).json({
                success: false,
                message: 'Job not found.',
            })
        }

        const is_owner = decoded?.id && job.business?.user?.toString() === decoded.id
        const is_admin = isAdmin(decoded?.role)
        const is_public = !job.closed && job.business?.status === BUSINESS_STATUS.APPROVED && job.business?.active

        if (!is_owner && !is_admin && !is_public) {
            return res.status(404).json({
                success: false,
                message: 'Job not found.',
            })
        }

        let similar_jobs = []

        if (show_similar_jobs) {

            const approved_business_ids = await Business.find({
                status: BUSINESS_STATUS.APPROVED,
                active: true,
            }).distinct('_id')

            similar_jobs = await Job.find({
                _id: { $ne: job._id },
                closed: false,
                business: { $in: approved_business_ids },
                $or: [
                    { employment_type: job.employment_type },
                    { workplace_type: job.workplace_type },
                ],
            })
                .select('title employment_type workplace_type location business createdAt')
                .populate('business', 'name logo')
                .sort({ createdAt: -1 })
                .limit(3)
                .lean({ virtuals: true })
        }

        const job_ids = [
            job._id,
            ...similar_jobs.map((similar_job) => similar_job._id),
        ]

        const applied_job_ids = decoded?.id
            ? await JobApplication.find({
                job: { $in: job_ids },
                applicant: decoded.id,
            }).distinct('job')
            : []

        const applied_job_id_set = new Set(applied_job_ids.map((job_id) => job_id.toString()))

        return res.status(200).json({
            success: true,
            message: 'Job fetched successfully.',
            data: {
                ...job,
                applied: applied_job_id_set.has(job._id.toString()),
            },
            ...(show_similar_jobs
                ? {
                    similar_jobs: similar_jobs.map((similar_job) => ({
                        ...similar_job,
                        applied: applied_job_id_set.has(similar_job._id.toString()),
                    })),
                }
                : {}),
        })

    } catch (error) {
        logger.error(`Get Job Error: ${error.message}`)
        next(error)
    }
}

export const updateJob = async (req, res, next) => {
    try {

        const { body, params, decoded } = req
        const { id } = params

        const job = await Job.findById(id).populate('business', 'user')

        if (!job) {
            return res.status(404).json({
                success: false,
                message: 'Job not found.',
            })
        }

        if (!isJobOwner(job, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        const {
            title,
            description,
            employment_type,
            workplace_type,
            location,
        } = body

        const updated_fields = {}

        if (title !== undefined) updated_fields.title = title
        if (description !== undefined) updated_fields.description = description
        if (employment_type !== undefined) updated_fields.employment_type = employment_type
        if (workplace_type !== undefined) updated_fields.workplace_type = workplace_type
        if (location !== undefined) updated_fields.location = location

        const updated_job = await Job.findByIdAndUpdate(
            id,
            { $set: updated_fields },
            { new: true, runValidators: true, lean: true }
        )

        logger.info(`Job updated: ${updated_job.title}`)

        return res.status(200).json({
            success: true,
            message: 'Job updated successfully.',
            data: updated_job,
        })

    } catch (error) {
        logger.error(`Update Job Error: ${error.message}`)
        next(error)
    }
}

export const closeJob = async (req, res, next) => {
    try {

        const { params, decoded } = req
        const { id } = params

        const job = await Job.findById(id).populate('business', 'user')

        if (!job) {
            return res.status(404).json({
                success: false,
                message: 'Job not found.',
            })
        }

        if (!isJobOwner(job, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        job.closed = !job.closed
        await job.save()
        job.depopulate('business')

        logger.info(`Job closed toggled: ${job.title} (${job.closed})`)

        return res.status(200).json({
            success: true,
            message: job.closed ? 'Job closed successfully.' : 'Job reopened successfully.',
            data: job.toObject(),
        })

    } catch (error) {
        logger.error(`Close Job Error: ${error.message}`)
        next(error)
    }
}

export const deleteJob = async (req, res, next) => {
    try {

        const { params, decoded } = req
        const { id } = params

        const job = await Job.findById(id).populate('business', 'user')

        if (!job) {
            return res.status(404).json({
                success: false,
                message: 'Job not found.',
            })
        }

        if (!isJobOwner(job, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        const resume_paths = await JobApplication.distinct('resume.path', { job: id })

        await Promise.all([
            Job.findByIdAndDelete(id),
            JobApplication.deleteMany({ job: id }),
        ])

        await removeResumeIfUnused(resume_paths)

        logger.info(`Job deleted: ${job.title}`)

        return res.status(200).json({
            success: true,
            message: 'Job deleted successfully.',
        })

    } catch (error) {
        logger.error(`Delete Job Error: ${error.message}`)
        next(error)
    }
}

export const applyToJob = async (req, res, next) => {
    try {

        const { params, body, decoded } = req
        const { id } = params
        const message = typeof body?.message === 'string' ? body.message.trim() : ''

        const job = await Job.findById(id).populate('business', 'user name status active')

        if (!job) {
            return res.status(404).json({
                success: false,
                message: 'Job not found.',
            })
        }

        if (job.closed) {
            return res.status(400).json({
                success: false,
                message: 'This job is not accepting applications.',
            })
        }

        if (!job.business || job.business.status !== BUSINESS_STATUS.APPROVED || !job.business.active) {
            return res.status(400).json({
                success: false,
                message: 'This job is not accepting applications.',
            })
        }

        if (isBusinessOwner(job.business, decoded.id)) {
            return res.status(400).json({
                success: false,
                message: 'You cannot apply to your own job.',
            })
        }

        const existing = await JobApplication.exists({ job: id, applicant: decoded.id })

        if (existing) {
            return res.status(409).json({
                success: false,
                message: 'You have already applied to this job.',
            })
        }

        const applicant = await User.findById(decoded.id).select('name resume').lean()

        // Snapshot the current resume (if any). Replacing it later on the profile won't change what this business sees.
        const application = await JobApplication.create({
            job: id,
            business: job.business._id,
            applicant: decoded.id,
            resume: applicant?.resume?.path ? applicant.resume : null,
            message: message || null,
        })

        sendPushToUser({
            user_id: job.business.user,
            title: 'You have a new applicant',
            body: `${applicant?.name || 'Someone'} just applied for ${job.title} at ${job.business.name}.`,
            type: NOTIFICATION_TYPES.JOB_APPLICATION,
            data: {
                job_id: String(job._id),
                application_id: String(application._id),
                business_id: String(job.business._id),
            },
        })

        logger.info(`Job application created: job=${id} applicant=${decoded.id}`)

        return res.status(201).json({
            success: true,
            message: 'Applied to job successfully.',
            data: { ...application.toObject(), resume: toResumeInfo(application.resume) },
        })

    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'You have already applied to this job.',
            })
        }

        logger.error(`Apply To Job Error: ${error.message}`)
        next(error)
    }
}

export const getJobApplications = async (req, res, next) => {
    try {

        const { params, decoded } = req
        const { id } = params

        const job = await Job.findById(id).populate('business', 'user')

        if (!job) {
            return res.status(404).json({
                success: false,
                message: 'Job not found.',
            })
        }

        if (!isJobOwner(job, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        const applications = await JobApplication.find({ job: id })
            .select('applicant resume message createdAt')
            .populate('applicant', 'name email image phone dialing_code country_code')
            .sort({ createdAt: -1 })
            .lean({ virtuals: true })

        return res.status(200).json({
            success: true,
            message: 'Job applications fetched successfully.',
            data: applications.map((application) => ({
                ...application,
                resume: toResumeInfo(application.resume),
            })),
        })

    } catch (error) {
        logger.error(`Get Job Applications Error: ${error.message}`)
        next(error)
    }
}

export const getApplicationResumeLink = async (req, res, next) => {
    try {

        const { params, decoded } = req
        const { id } = params

        const application = await JobApplication.findById(id)
            .select('job applicant resume')
            .populate({ path: 'job', select: 'business', populate: { path: 'business', select: 'user' } })
            .lean()

        if (!application) {
            return res.status(404).json({
                success: false,
                message: 'Application not found.',
            })
        }

        // Only the business that received the application, the applicant, or an admin.
        const is_applicant = String(application.applicant) === String(decoded.id)
        const is_employer = application.job && isJobOwner(application.job, decoded.id)

        if (!is_employer && !is_applicant && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        if (!application.resume?.path) {
            return res.status(404).json({
                success: false,
                message: 'No resume was attached to this application.',
            })
        }

        return res.status(200).json({
            success: true,
            message: 'Resume link generated successfully.',
            data: { url: createResumeLink(application.resume) },
        })

    } catch (error) {
        logger.error(`Get Application Resume Link Error: ${error.message}`)
        next(error)
    }
}
