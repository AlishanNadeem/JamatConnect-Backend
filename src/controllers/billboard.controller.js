import logger from '../config/logger.js'
import Billboard from '../models/billboard.model.js'
import BillboardPurchase, { BILLBOARD_PURCHASE_STATUS } from '../models/billboardPurchase.model.js'
import Business from '../models/business.model.js'
import {
    applyBillboardPurchase,
    BILLBOARD_ACTIVE_LIMIT,
    BILLBOARD_DURATION_DAYS,
    countActiveBillboards,
    findPendingBillboardPurchase,
    getBillboardPricing,
    populateBillboard,
    validateBillboardClaim,
} from '../services/billboard.service.js'
import { getStripe } from '../services/ad-credit.service.js'
import {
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

const getBillboardAvailability = async () => {
    const active_count = await countActiveBillboards()

    return {
        active_count,
        active_limit: BILLBOARD_ACTIVE_LIMIT,
        open_slots: Math.max(0, BILLBOARD_ACTIVE_LIMIT - active_count),
        duration_days: BILLBOARD_DURATION_DAYS,
    }
}

export const getBillboardPricingInfo = async (req, res, next) => {
    try {
        const pricing = getBillboardPricing()

        return res.status(200).json({
            success: true,
            message: 'Billboard pricing fetched successfully.',
            data: {
                monthly_price_cents: pricing.monthly_price_cents,
                currency: pricing.currency,
                duration_days: BILLBOARD_DURATION_DAYS,
                active_limit: BILLBOARD_ACTIVE_LIMIT,
            },
        })
    } catch (error) {
        logger.error(`Get Billboard Pricing Error: ${error.message}`)
        next(error)
    }
}

const buildIntentResponse = (payment_intent, pricing, resumed = false) => ({
    success: true,
    message: resumed ? 'Payment resumed.' : 'Payment started.',
    data: {
        client_secret: payment_intent.client_secret,
        payment_intent_id: payment_intent.id,
        monthly_price_cents: pricing.monthly_price_cents,
        amount_cents: pricing.monthly_price_cents,
        currency: pricing.currency,
    },
})

export const createBillboardPurchaseIntent = async (req, res, next) => {
    try {
        const { business, special } = req.body

        await validateBillboardClaim({
            business,
            special,
            user_id: req.decoded.id,
            role: req.decoded?.role,
        })

        const pricing = getBillboardPricing()
        const { monthly_price_cents, currency } = pricing
        const stripe = getStripe()

        const pending = await findPendingBillboardPurchase(business)

        if (pending && String(pending.user) === String(req.decoded.id)) {
            const existing_intent = await stripe.paymentIntents.retrieve(pending.stripe_payment_intent_id)

            if (existing_intent.status === 'succeeded') {
                const result = await applyBillboardPurchase(existing_intent)
                const slot = result?.slot ? mapSlot(result.slot) : null

                return res.status(200).json({
                    success: true,
                    message: slot?.status === BILLBOARD_STATUS.ACTIVE
                        ? 'Billboard slot activated.'
                        : 'Added to billboard waitlist.',
                    data: {
                        already_paid: true,
                        payment_intent_id: existing_intent.id,
                        slot,
                    },
                })
            }

            const can_resume = !['canceled', 'succeeded'].includes(existing_intent.status)

            if (can_resume) {
                // Reuse an open intent so the business cannot start a second charge.
                if (String(pending.special) !== String(special)) {
                    pending.special = special
                    await pending.save()
                    await stripe.paymentIntents.update(existing_intent.id, {
                        metadata: {
                            ...existing_intent.metadata,
                            special_id: String(special),
                        },
                    })
                }

                return res.status(200).json(buildIntentResponse(existing_intent, pricing, true))
            }

            pending.status = BILLBOARD_PURCHASE_STATUS.FAILED
            await pending.save()
        } else if (pending) {
            return res.status(409).json({
                success: false,
                message: 'A billboard payment is already in progress for this business.',
            })
        }

        const payment_intent = await stripe.paymentIntents.create({
            amount: monthly_price_cents,
            currency,
            automatic_payment_methods: { enabled: true },
            metadata: {
                purpose: 'billboard',
                user_id: String(req.decoded.id),
                business_id: String(business),
                special_id: String(special),
            },
        })

        await BillboardPurchase.create({
            user: req.decoded.id,
            business,
            special,
            amount_cents: monthly_price_cents,
            currency,
            status: BILLBOARD_PURCHASE_STATUS.PENDING,
            stripe_payment_intent_id: payment_intent.id,
        })

        return res.status(201).json(buildIntentResponse(payment_intent, pricing))
    } catch (error) {
        logger.error(`Create Billboard Intent Error: ${error.message}`)

        if (error.status) {
            return res.status(error.status).json({
                success: false,
                message: error.message,
                data: error.data,
            })
        }

        next(error)
    }
}

export const confirmBillboardPurchase = async (req, res, next) => {
    try {
        const payment_intent_id = String(req.body?.payment_intent_id || '').trim()

        if (!payment_intent_id) {
            return res.status(400).json({
                success: false,
                message: 'Payment intent is required.',
            })
        }

        const purchase = await BillboardPurchase.findOne({ stripe_payment_intent_id: payment_intent_id })

        if (!purchase || String(purchase.user) !== String(req.decoded.id)) {
            return res.status(404).json({
                success: false,
                message: 'Purchase not found.',
            })
        }

        const stripe = getStripe()
        const payment_intent = await stripe.paymentIntents.retrieve(payment_intent_id)

        if (payment_intent.metadata?.purpose !== 'billboard') {
            return res.status(400).json({
                success: false,
                message: 'Invalid payment intent.',
            })
        }

        if (payment_intent.metadata?.user_id !== String(req.decoded.id)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        if (payment_intent.status !== 'succeeded') {
            return res.status(400).json({
                success: false,
                message: 'Payment has not completed yet.',
            })
        }

        const result = await applyBillboardPurchase(payment_intent)

        if (!result?.slot) {
            return res.status(500).json({
                success: false,
                message: 'Payment received, but the billboard slot could not be created. Please contact support.',
            })
        }

        const slot = mapSlot(result.slot)

        return res.status(200).json({
            success: true,
            message: result.already_applied
                ? (slot.status === BILLBOARD_STATUS.ACTIVE
                    ? 'Billboard slot was already activated.'
                    : 'Billboard purchase was already applied.')
                : (slot.status === BILLBOARD_STATUS.ACTIVE
                    ? 'Billboard slot activated.'
                    : 'Added to billboard waitlist.'),
            data: slot,
        })
    } catch (error) {
        logger.error(`Confirm Billboard Purchase Error: ${error.message}`)

        if (error.status) {
            return res.status(error.status).json({
                success: false,
                message: error.message,
                data: error.data,
            })
        }

        next(error)
    }
}

export const claimBillboard = async (req, res) => {
    return res.status(400).json({
        success: false,
        message: 'Billboard slots require payment. Start a purchase intent instead.',
        code: 'BILLBOARD_PAYMENT_REQUIRED',
    })
}

export const getMyBillboard = async (req, res, next) => {
    try {
        const { decoded, query } = req
        const { business } = query

        const owned_ids = await Business.find({ user: decoded.id }).distinct('_id')
        const pricing = getBillboardPricing()

        const availability = await getBillboardAvailability()

        if (!owned_ids.length) {
            return res.status(200).json({
                success: true,
                message: 'Billboard slot fetched successfully.',
                data: null,
                pricing: {
                    monthly_price_cents: pricing.monthly_price_cents,
                    currency: pricing.currency,
                },
                availability,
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
            pricing: {
                monthly_price_cents: pricing.monthly_price_cents,
                currency: pricing.currency,
            },
            availability,
        })
    } catch (error) {
        logger.error(`Get My Billboard Error: ${error.message}`)
        next(error)
    }
}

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
