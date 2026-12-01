import logger from '../config/logger.js'
import { buildPaginationResponse, getPagination } from '../helpers/pagination.js'
import Business from '../models/business.model.js'
import Service from '../models/service.model.js'
import { isBusinessOwner } from '../services/business.service.js'
import { isServiceOwner } from '../services/service.service.js'
import { BUSINESS_STATUS, isAdmin, searchRegex } from '../utils/index.js'

const populateBusiness = {
    path: 'business',
    select: 'name logo image user category status active',
    populate: { path: 'category', select: 'name' },
}

export const createService = async (req, res, next) => {
    try {
        const { body, decoded } = req
        const { business, name, description, price } = body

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
                message: 'Business must be approved and active to add services.',
            })
        }

        let service = new Service({
            business,
            name,
            description,
            price,
        })

        await service.save()
        service = await Service.findById(service._id)
            .populate(populateBusiness)
            .lean({ virtuals: true })

        logger.info(`Service created: ${service.name}`)

        return res.status(201).json({
            success: true,
            message: 'Service created successfully.',
            data: service,
        })
    } catch (error) {
        logger.error(`Create Service Error: ${error.message}`)
        next(error)
    }
}

export const getMyServices = async (req, res, next) => {
    try {
        const { decoded, query } = req
        const { business, search } = query
        const { skip, limit, page, page_size } = getPagination(query)

        const owned_business_ids = await Business.find({ user: decoded.id }).distinct('_id')

        if (!owned_business_ids.length) {
            return res.status(200).json({
                success: true,
                message: 'Services fetched successfully.',
                ...buildPaginationResponse([], 0, page, page_size),
            })
        }

        const filter = {
            business: { $in: owned_business_ids },
        }

        if (business) {
            const owns_business = owned_business_ids.some((id) => String(id) === String(business))
            if (!owns_business && !isAdmin(decoded?.role)) {
                return res.status(403).json({
                    success: false,
                    message: 'Unauthorized.',
                })
            }
            filter.business = business
        }

        if (search) {
            filter.$or = [
                { name: searchRegex(search) },
                { description: searchRegex(search) },
            ]
        }

        const service_query = Service.find(filter)
            .populate(populateBusiness)
            .sort({ createdAt: -1 })

        if (skip !== null && limit !== null) {
            service_query.skip(skip).limit(limit)
        }

        const [services, total] = await Promise.all([
            service_query.lean({ virtuals: true }),
            Service.countDocuments(filter),
        ])

        return res.status(200).json({
            success: true,
            message: 'Services fetched successfully.',
            ...buildPaginationResponse(services, total, page, page_size),
        })
    } catch (error) {
        logger.error(`Get My Services Error: ${error.message}`)
        next(error)
    }
}

export const getServicesByBusiness = async (req, res, next) => {
    try {
        const { params, query } = req
        const { id } = params
        const { skip, limit, page, page_size } = getPagination(query)

        const business = await Business.findById(id).select('status active')

        if (!business || business.status !== BUSINESS_STATUS.APPROVED || !business.active) {
            return res.status(200).json({
                success: true,
                message: 'Services fetched successfully.',
                ...buildPaginationResponse([], 0, page, page_size),
            })
        }

        const filter = {
            business: id,
            is_active: true,
        }

        const service_query = Service.find(filter)
            .populate(populateBusiness)
            .sort({ createdAt: -1 })

        if (skip !== null && limit !== null) {
            service_query.skip(skip).limit(limit)
        }

        const [services, total] = await Promise.all([
            service_query.lean({ virtuals: true }),
            Service.countDocuments(filter),
        ])

        return res.status(200).json({
            success: true,
            message: 'Services fetched successfully.',
            ...buildPaginationResponse(services, total, page, page_size),
        })
    } catch (error) {
        logger.error(`Get Business Services Error: ${error.message}`)
        next(error)
    }
}

export const getServiceById = async (req, res, next) => {
    try {
        const { params } = req
        const { id } = params

        const service = await Service.findById(id)
            .populate(populateBusiness)
            .lean({ virtuals: true })

        if (!service) {
            return res.status(404).json({
                success: false,
                message: 'Service not found.',
            })
        }

        return res.status(200).json({
            success: true,
            message: 'Service fetched successfully.',
            data: service,
        })
    } catch (error) {
        logger.error(`Get Service By Id Error: ${error.message}`)
        next(error)
    }
}

export const updateService = async (req, res, next) => {
    try {
        const { params, body, decoded } = req
        const { id } = params

        const service = await Service.findById(id).populate('business', 'user')

        if (!service) {
            return res.status(404).json({
                success: false,
                message: 'Service not found.',
            })
        }

        if (!isServiceOwner(service.business.user, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        const { name, description, price } = body
        if (name !== undefined) service.name = name
        if (description !== undefined) service.description = description
        if (price !== undefined) service.price = price

        await service.save()

        const updated = await Service.findById(id)
            .populate(populateBusiness)
            .lean({ virtuals: true })

        return res.status(200).json({
            success: true,
            message: 'Service updated successfully.',
            data: updated,
        })
    } catch (error) {
        logger.error(`Update Service Error: ${error.message}`)
        next(error)
    }
}

export const toggleServiceActive = async (req, res, next) => {
    try {
        const { params, decoded } = req
        const { id } = params

        const service = await Service.findById(id).populate('business', 'user')

        if (!service) {
            return res.status(404).json({
                success: false,
                message: 'Service not found.',
            })
        }

        if (!isServiceOwner(service.business.user, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        service.is_active = !service.is_active
        await service.save()

        const updated = await Service.findById(id)
            .populate(populateBusiness)
            .lean({ virtuals: true })

        return res.status(200).json({
            success: true,
            message: service.is_active ? 'Service activated successfully.' : 'Service deactivated successfully.',
            data: updated,
        })
    } catch (error) {
        logger.error(`Toggle Service Active Error: ${error.message}`)
        next(error)
    }
}

export const deleteService = async (req, res, next) => {
    try {
        const { params, decoded } = req
        const { id } = params

        const service = await Service.findById(id).populate('business', 'user')

        if (!service) {
            return res.status(404).json({
                success: false,
                message: 'Service not found.',
            })
        }

        if (!isServiceOwner(service.business.user, decoded.id) && !isAdmin(decoded?.role)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        await Service.findByIdAndDelete(id)

        return res.status(200).json({
            success: true,
            message: 'Service deleted successfully.',
            data: null,
        })
    } catch (error) {
        logger.error(`Delete Service Error: ${error.message}`)
        next(error)
    }
}
