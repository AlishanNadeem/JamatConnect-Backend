import Billboard from '../models/billboard.model.js'
import BillboardPurchase, { BILLBOARD_PURCHASE_STATUS } from '../models/billboardPurchase.model.js'
import Business from '../models/business.model.js'
import Special from '../models/special.model.js'
import { isBusinessOwner } from './business.service.js'
import {
    BILLBOARD_ACTIVE_LIMIT,
    BILLBOARD_DURATION_DAYS,
    BILLBOARD_STATUS,
    BUSINESS_STATUS,
    getBillboardTermDates,
    isAdmin,
} from '../utils/index.js'

export { BILLBOARD_ACTIVE_LIMIT, BILLBOARD_DURATION_DAYS }

const DEFAULT_MONTHLY_PRICE_CENTS = 4716
const DEFAULT_CURRENCY = 'aud'

export const populateBillboard = {
    path: 'special',
    populate: {
        path: 'business',
        select: 'name logo image category status active',
        populate: { path: 'category', select: 'name' },
    },
}

export const getBillboardPricing = () => {
    const parsed = Number(process.env.BILLBOARD_MONTHLY_PRICE_CENTS)
    const monthly_price_cents = Number.isFinite(parsed) && parsed > 0
        ? Math.round(parsed)
        : DEFAULT_MONTHLY_PRICE_CENTS
    const currency = String(
        process.env.BILLBOARD_CURRENCY
        || process.env.AD_CREDIT_CURRENCY
        || DEFAULT_CURRENCY,
    ).toLowerCase()

    return { monthly_price_cents, currency }
}

const isLiveSpecial = (special) => {
    if (!special) return false
    if (!special.is_active) return false
    if (special.expires_at && special.expires_at <= new Date()) return false
    return true
}

export const countActiveBillboards = async () => {
    return Billboard.countDocuments({ status: BILLBOARD_STATUS.ACTIVE })
}

export const getNextQueueOrder = async () => {
    const last = await Billboard.findOne({
        status: { $in: [BILLBOARD_STATUS.ACTIVE, BILLBOARD_STATUS.WAITLISTED] },
    })
        .sort({ queue_order: -1 })
        .select('queue_order')
        .lean()

    return (last?.queue_order || 0) + 1
}

export const activateBillboardSlot = async (slot, from = new Date()) => {
    const { starts_at, ends_at } = getBillboardTermDates(from)
    slot.status = BILLBOARD_STATUS.ACTIVE
    slot.starts_at = starts_at
    slot.ends_at = ends_at
    slot.impressions = 0
    await slot.save()
    return slot
}

export const moveToBackOfWaitlist = async (slot) => {
    const queue_order = await getNextQueueOrder()
    slot.status = BILLBOARD_STATUS.WAITLISTED
    slot.starts_at = null
    slot.ends_at = null
    slot.queue_order = queue_order
    await slot.save()
    return slot
}

export const promoteWaitlistToFillActive = async () => {
    let active_count = await countActiveBillboards()
    const promoted = []

    while (active_count < BILLBOARD_ACTIVE_LIMIT) {
        const next = await Billboard.findOne({ status: BILLBOARD_STATUS.WAITLISTED })
            .sort({ queue_order: 1, createdAt: 1 })

        if (!next) break

        await activateBillboardSlot(next)
        promoted.push(next)
        active_count += 1
    }

    return promoted
}

export const runBillboardCycle = async () => {
    const now = new Date()

    const ended = await Billboard.find({
        status: BILLBOARD_STATUS.ACTIVE,
        ends_at: { $lte: now },
    })

    for (const slot of ended) {
        await moveToBackOfWaitlist(slot)
    }

    const promoted = await promoteWaitlistToFillActive()

    return {
        requeued: ended.length,
        promoted: promoted.length,
    }
}

export const validateBillboardClaim = async ({
    business,
    special,
    user_id,
    role,
    require_live_special = true,
    require_open_slot = true,
}) => {
    const business_doc = await Business.findById(business)

    if (!business_doc) {
        const error = new Error('Business not found.')
        error.status = 404
        throw error
    }

    if (!isBusinessOwner(business_doc, user_id) && !isAdmin(role)) {
        const error = new Error('Unauthorized.')
        error.status = 403
        throw error
    }

    if (business_doc.status !== BUSINESS_STATUS.APPROVED || !business_doc.active) {
        const error = new Error('Business must be approved and active.')
        error.status = 400
        throw error
    }

    const special_doc = await Special.findById(special)

    if (!special_doc || String(special_doc.business) !== String(business)) {
        const error = new Error('Special not found for this business.')
        error.status = 400
        throw error
    }

    if (require_live_special && !isLiveSpecial(special_doc)) {
        const error = new Error('Special must be active and not expired.')
        error.status = 400
        throw error
    }

    if (require_open_slot) {
        const existing = await Billboard.findOne({
            business,
            status: { $in: [BILLBOARD_STATUS.ACTIVE, BILLBOARD_STATUS.WAITLISTED] },
        })

        if (existing) {
            const error = new Error('This business already has an active or waitlisted billboard slot.')
            error.status = 409
            error.data = existing.toObject({ virtuals: true })
            throw error
        }
    }

    return { business_doc, special_doc }
}

export const findPendingBillboardPurchase = async (business) => {
    return BillboardPurchase.findOne({
        business,
        status: BILLBOARD_PURCHASE_STATUS.PENDING,
    }).sort({ createdAt: -1 })
}

export const createBillboardSlotAfterPayment = async ({ business, special }) => {
    const queue_order = await getNextQueueOrder()
    const active_count = await countActiveBillboards()

    const slot = new Billboard({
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

    return slot
}

const loadPopulatedSlot = async (billboard_id) => {
    if (!billboard_id) return null

    return Billboard.findById(billboard_id)
        .populate(populateBillboard)
        .populate('business', 'name logo image')
        .lean({ virtuals: true })
}

export const applyBillboardPurchase = async (payment_intent) => {
    const payment_intent_id = payment_intent?.id
    const user_id = payment_intent?.metadata?.user_id
    const business_id = payment_intent?.metadata?.business_id
    const special_id = payment_intent?.metadata?.special_id

    if (!payment_intent_id || !user_id || !business_id || !special_id) {
        return null
    }

    const existing = await BillboardPurchase.findOne({ stripe_payment_intent_id: payment_intent_id })

    if (!existing) {
        return null
    }

    if (existing.status === BILLBOARD_PURCHASE_STATUS.SUCCEEDED) {
        return {
            slot: await loadPopulatedSlot(existing.billboard),
            already_applied: true,
        }
    }

    if (existing.status !== BILLBOARD_PURCHASE_STATUS.PENDING) {
        return null
    }

    let slot = await Billboard.findOne({
        business: business_id,
        status: { $in: [BILLBOARD_STATUS.ACTIVE, BILLBOARD_STATUS.WAITLISTED] },
    })

    if (!slot) {
        // Payment already succeeded — don't block fulfilment if the special
        // briefly went inactive between checkout and confirm/webhook.
        await validateBillboardClaim({
            business: business_id,
            special: special_id,
            user_id,
            require_live_special: false,
            require_open_slot: true,
        })

        try {
            slot = await createBillboardSlotAfterPayment({
                business: business_id,
                special: special_id,
            })
        } catch (error) {
            if (error?.code !== 11000) throw error

            slot = await Billboard.findOne({
                business: business_id,
                status: { $in: [BILLBOARD_STATUS.ACTIVE, BILLBOARD_STATUS.WAITLISTED] },
            })
        }
    }

    const claimed = await BillboardPurchase.findOneAndUpdate(
        {
            stripe_payment_intent_id: payment_intent_id,
            status: BILLBOARD_PURCHASE_STATUS.PENDING,
        },
        {
            $set: {
                status: BILLBOARD_PURCHASE_STATUS.SUCCEEDED,
                amount_cents: payment_intent.amount,
                currency: payment_intent.currency,
                user: user_id,
                business: business_id,
                special: special_id,
                billboard: slot?._id || null,
            },
        },
        { new: true },
    )

    if (!claimed) {
        const purchase = await BillboardPurchase.findOne({ stripe_payment_intent_id: payment_intent_id })
        return {
            slot: await loadPopulatedSlot(purchase?.billboard || slot?._id),
            already_applied: true,
        }
    }

    return {
        slot: await loadPopulatedSlot(slot?._id),
        already_applied: false,
    }
}

export const markBillboardPurchaseFailed = async (payment_intent_id) => {
    if (!payment_intent_id) return

    await BillboardPurchase.findOneAndUpdate(
        {
            stripe_payment_intent_id: payment_intent_id,
            status: BILLBOARD_PURCHASE_STATUS.PENDING,
        },
        { $set: { status: BILLBOARD_PURCHASE_STATUS.FAILED } },
    )
}
