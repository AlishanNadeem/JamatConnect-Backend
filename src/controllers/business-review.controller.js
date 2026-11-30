import logger from '../config/logger.js'
import { buildPaginationResponse, getPagination } from '../helpers/pagination.js'
import Business from '../models/business.model.js'
import BusinessReview from '../models/business-review.model.js'
import { getBusinessByIdentifier, isBusinessOwner } from '../services/business.service.js'
import { sendPushToUser } from '../services/notification.service.js'
import { BUSINESS_STATUS, getMediaUrl, NOTIFICATION_TYPES } from '../utils/index.js'

const mapReview = (review) => ({
    id: String(review._id),
    rating: review.rating,
    comment: review.comment || '',
    created_at: review.createdAt,
    name: review.user?.name || 'Member',
    image_url: review.user?.image_url || getMediaUrl(review.user?.image) || null,
    user_id: review.user?._id ? String(review.user._id) : String(review.user),
})

const refreshBusinessReviewStats = async (business_id) => {
    const [stats] = await BusinessReview.aggregate([
        { $match: { business: business_id } },
        {
            $group: {
                _id: null,
                review_count: { $sum: 1 },
                average_rating: { $avg: '$rating' },
            },
        },
    ])

    const review_count = stats?.review_count || 0
    const average_rating = review_count
        ? Number((stats.average_rating || 0).toFixed(1))
        : 0

    await Business.findByIdAndUpdate(business_id, {
        $set: { review_count, average_rating },
    })

    return { review_count, average_rating }
}

const isReviewableBusiness = (business) => (
    Boolean(business)
    && business.status === BUSINESS_STATUS.APPROVED
    && business.active
)

const buildReviewContext = async (business, user_id) => {
    const is_owner = isBusinessOwner(business, user_id)
    let my_review = null

    if (!is_owner) {
        const existing = await BusinessReview.findOne({
            business: business._id,
            user: user_id,
        }).lean()

        if (existing) {
            my_review = {
                id: String(existing._id),
                rating: existing.rating,
                comment: existing.comment || '',
            }
        }
    }

    return {
        business_id: String(business._id),
        business_name: business.name,
        logo_url: business.logo_url || null,
        review_count: business.review_count || 0,
        average_rating: business.average_rating || 0,
        is_owner,
        can_review: !is_owner && !my_review,
        my_review,
    }
}

const createReviewForBusiness = async (business, user_id, { rating, comment }) => {
    if (isBusinessOwner(business, user_id)) {
        const error = new Error('You cannot review your own business.')
        error.status = 403
        throw error
    }

    const existing = await BusinessReview.findOne({
        business: business._id,
        user: user_id,
    }).select('_id')

    if (existing) {
        const error = new Error('You have already reviewed this business.')
        error.status = 409
        throw error
    }

    const review = await BusinessReview.create({
        business: business._id,
        user: user_id,
        rating,
        comment,
    })

    const stats = await refreshBusinessReviewStats(business._id)

    await review.populate({
        path: 'user',
        select: 'name image',
    })

    const mapped_review = mapReview(review.toObject({ virtuals: true }))
    const owner_id = business.user?._id || business.user
    const reviewer_name = mapped_review.name || 'Someone'
    const star_label = `${mapped_review.rating} star${mapped_review.rating === 1 ? '' : 's'}`

    sendPushToUser({
        user_id: owner_id,
        title: 'New review received',
        body: `${reviewer_name} left a ${star_label} review on ${business.name}.`,
        type: NOTIFICATION_TYPES.BUSINESS_REVIEW,
        data: {
            business_id: String(business._id),
            review_id: mapped_review.id,
            rating: String(mapped_review.rating),
        },
    })

    return {
        stats,
        review: mapped_review,
    }
}

const parseReviewBody = (body) => {
    const rating = Number(body.rating)
    const comment = typeof body.comment === 'string' ? body.comment.trim() : ''

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        const error = new Error('Rating must be a whole number between 1 and 5.')
        error.status = 400
        throw error
    }

    return { rating, comment }
}

export const getReviewContextByBusinessId = async (req, res, next) => {
    try {
        const { params, decoded } = req
        const business = await getBusinessByIdentifier(params.id)

        if (!isReviewableBusiness(business)) {
            return res.status(404).json({
                success: false,
                message: 'Business not found.',
            })
        }

        return res.status(200).json({
            success: true,
            message: 'Review context fetched successfully.',
            data: await buildReviewContext(business, decoded.id),
        })
    } catch (error) {
        logger.error(`Get Review Context By Business Error: ${error.message}`)
        next(error)
    }
}

export const createBusinessReviewById = async (req, res, next) => {
    try {
        const { params, body, decoded } = req
        const { rating, comment } = parseReviewBody(body)
        const business = await getBusinessByIdentifier(params.id, { lean: false })

        if (!isReviewableBusiness(business)) {
            return res.status(404).json({
                success: false,
                message: 'Business not found.',
            })
        }

        const result = await createReviewForBusiness(business, decoded.id, { rating, comment })

        return res.status(201).json({
            success: true,
            message: 'Review submitted successfully.',
            data: {
                review: result.review,
                ...result.stats,
            },
        })
    } catch (error) {
        if (error?.status) {
            return res.status(error.status).json({
                success: false,
                message: error.message,
            })
        }

        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'You have already reviewed this business.',
            })
        }

        logger.error(`Create Business Review Error: ${error.message}`)
        next(error)
    }
}

export const deleteBusinessReviewById = async (req, res, next) => {
    try {
        const { params, decoded } = req
        const business = await getBusinessByIdentifier(params.id)

        if (!business) {
            return res.status(404).json({
                success: false,
                message: 'Business not found.',
            })
        }

        const review = await BusinessReview.findOneAndDelete({
            business: business._id,
            user: decoded.id,
        })

        if (!review) {
            return res.status(404).json({
                success: false,
                message: 'Review not found.',
            })
        }

        const stats = await refreshBusinessReviewStats(business._id)

        return res.status(200).json({
            success: true,
            message: 'Review deleted successfully.',
            data: stats,
        })
    } catch (error) {
        logger.error(`Delete Business Review Error: ${error.message}`)
        next(error)
    }
}

export const getBusinessReviews = async (req, res, next) => {
    try {
        const { params, query } = req
        const { id } = params
        const { skip, limit, page, page_size } = getPagination(query)

        const business = await getBusinessByIdentifier(id)

        if (!business) {
            return res.status(404).json({
                success: false,
                message: 'Business not found.',
            })
        }

        const filter = { business: business._id }
        const review_query = BusinessReview.find(filter)
            .populate('user', 'name image')
            .sort({ createdAt: -1 })

        if (skip !== null && limit !== null) {
            review_query.skip(skip).limit(limit)
        }

        const [reviews, total] = await Promise.all([
            review_query.lean({ virtuals: true }),
            BusinessReview.countDocuments(filter),
        ])

        const data = reviews.map(mapReview)

        return res.status(200).json({
            success: true,
            message: 'Reviews fetched successfully.',
            ...(page !== null
                ? buildPaginationResponse(data, total, page, page_size)
                : { data }),
            meta: {
                review_count: business.review_count || total,
                average_rating: business.average_rating || 0,
            },
        })
    } catch (error) {
        logger.error(`Get Business Reviews Error: ${error.message}`)
        next(error)
    }
}
