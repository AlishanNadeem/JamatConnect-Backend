import logger from '../config/logger.js'
import Billboard from '../models/billboard.model.js'
import Business from '../models/business.model.js'
import Special from '../models/special.model.js'
import { isBusinessOwner } from '../services/business.service.js'
import {
    activateBillboardSlot,
    countActiveBillboards,
    getNextQueueOrder,
    populateBillboard,
} from '../services/billboard.service.js'
import {
    BILLBOARD_ACTIVE_LIMIT,
    BILLBOARD_STATUS,
    BUSINESS_STATUS,
    isAdmin,
} from '../utils/index.js'

const isLiveSpecial = (special) => {
    if (!special) return false
    if (!special.is_active) return false
    if (special.expires_at && special.expires_at <= new Date()) return false
    return true
}

const mapSlot = (slot) => {
    if (!slot) return null
    return {
        ...slot,
        label: 'Sponsored',
    }
}

export const claimBillboard = async (req, res, next) => {
    try {
        const { body, decoded } = req
        const { business, special } = body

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
                message: 'Business must be approved and active.',
            })
        }

        const special_doc = await Special.findById(special)

        if (!special_doc || String(special_doc.business) !== String(business)) {
            return res.status(400).json({
                success: false,
                message: 'Special not found for this business.',
            })
        }

        if (!isLiveSpecial(special_doc)) {
            return res.status(400).json({
                success: false,
                message: 'Special must be active and not expired.',
            })
        }

        const existing = await Billboard.findOne({
            business,
            status: { $in: [BILLBOARD_STATUS.ACTIVE, BILLBOARD_STATUS.WAITLISTED] },
        })

        if (existing) {
            return res.status(409).json({
                success: false,
                message: 'This business already has an active or waitlisted billboard slot.',
                data: existing.toObject({ virtuals: true }),
            })
        }

        const queue_order = await getNextQueueOrder()
        const active_count = await countActiveBillboards()

        let slot = new Billboard({
            business,
            special,
            queue_order,
            impressions: 0,
            status: BILLBOARD_STATUS.WAITLISTED,
            starts_at: null,
            ends_at: null,
        })

        if (active_count < BILLBOARD_ACTIVE_LIMIT) {
            await activateBillboardSlot(slot)
        } else {
            await slot.save()
        }

        slot = await Billboard.findById(slot._id)
            .populate(populateBillboard)
            .populate('business', 'name logo image')
            .lean({ virtuals: true })

        logger.info(`Billboard claimed: business=${business} status=${slot.status}`)

        return res.status(201).json({
            success: true,
            message: slot.status === BILLBOARD_STATUS.ACTIVE
                ? 'Billboard slot activated.'
                : 'Added to billboard waitlist.',
            data: mapSlot(slot),
        })
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'This business already has an active or waitlisted billboard slot.',
            })
        }
        logger.error(`Claim Billboard Error: ${error.message}`)
        next(error)
    }
}

export const getMyBillboard = async (req, res, next) => {
    try {
        const { decoded, query } = req
        const { business } = query

        const owned_ids = await Business.find({ user: decoded.id }).distinct('_id')

        if (!owned_ids.length) {
            return res.status(200).json({
                success: true,
                message: 'Billboard slot fetched successfully.',
                data: null,
            })
        }

        const filter = {
            business: { $in: owned_ids },
            status: { $in: [BILLBOARD_STATUS.ACTIVE, BILLBOARD_STATUS.WAITLISTED] },
        }

        if (business) {
            const owns = owned_ids.some((id) => String(id) === String(business))
            if (!owns && !isAdmin(decoded?.role)) {
                return res.status(403).json({
                    success: false,
                    message: 'Unauthorized.',
                })
            }
            filter.business = business
        }

        const slot = await Billboard.findOne(filter)
            .sort({ createdAt: -1 })
            .populate(populateBillboard)
            .populate('business', 'name logo image')
            .lean({ virtuals: true })

        let waitlist_position = null
        if (slot?.status === BILLBOARD_STATUS.WAITLISTED) {
            waitlist_position = await Billboard.countDocuments({
                status: BILLBOARD_STATUS.WAITLISTED,
                queue_order: { $lte: slot.queue_order },
            })
        }

        return res.status(200).json({
            success: true,
            message: 'Billboard slot fetched successfully.',
            data: slot
                ? {
                    ...mapSlot(slot),
                    waitlist_position,
                }
                : null,
        })
    } catch (error) {
        logger.error(`Get My Billboard Error: ${error.message}`)
        next(error)
    }
}

// Active slots whose business is approved and live and whose special is still running.
const findVisibleBillboards = async () => {
    const actives = await Billboard.find({
        status: BILLBOARD_STATUS.ACTIVE,
        ends_at: { $gt: new Date() },
    })
        .populate(populateBillboard)
        .populate({
            path: 'business',
            select: 'name logo image category status active',
            populate: { path: 'category', select: 'name' },
        })
        .sort({ impressions: 1, createdAt: 1 })
        .lean({ virtuals: true })

    return actives.filter((slot) => {
        const business = slot.business || slot.special?.business
        const special = slot.special
        if (!business || business.status !== BUSINESS_STATUS.APPROVED || !business.active) return false
        if (!isLiveSpecial(special)) return false
        return true
    })
}

export const getActiveBillboard = async (req, res, next) => {
    try {
        const visible = await findVisibleBillboards()

        if (!visible.length) {
            return res.status(200).json({
                success: true,
                message: 'No active billboard.',
                data: null,
            })
        }

        const next = visible[0]

        await Billboard.findByIdAndUpdate(next._id, {
            $inc: { impressions: 1 },
        })

        return res.status(200).json({
            success: true,
            message: 'Active billboard fetched successfully.',
            data: mapSlot({
                ...next,
                impressions: (next.impressions || 0) + 1,
            }),
        })
    } catch (error) {
        logger.error(`Get Active Billboard Error: ${error.message}`)
        next(error)
    }
}

// Every visible slot, for the rotating Home billboard. Each one shown counts as an impression.
export const getActiveBillboards = async (req, res, next) => {
    try {
        const visible = await findVisibleBillboards()

        if (visible.length) {
            await Billboard.updateMany(
                { _id: { $in: visible.map((slot) => slot._id) } },
                { $inc: { impressions: 1 } },
            )
        }

        return res.status(200).json({
            success: true,
            message: visible.length ? 'Active billboards fetched successfully.' : 'No active billboards.',
            data: visible.map((slot) => mapSlot({
                ...slot,
                impressions: (slot.impressions || 0) + 1,
            })),
        })
    } catch (error) {
        logger.error(`Get Active Billboards Error: ${error.message}`)
        next(error)
    }
}

