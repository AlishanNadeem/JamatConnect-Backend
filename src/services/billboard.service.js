import Billboard from '../models/billboard.model.js'
import {
    BILLBOARD_ACTIVE_LIMIT,
    BILLBOARD_STATUS,
    getBillboardTermDates,
} from '../utils/index.js'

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

export const populateBillboard = {
    path: 'special',
    populate: {
        path: 'business',
        select: 'name logo image category status active',
        populate: { path: 'category', select: 'name' },
    },
}
