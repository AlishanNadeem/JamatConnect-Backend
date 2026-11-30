import mongoose from 'mongoose'
import Business from '../models/business.model.js'
import Special from '../models/special.model.js'

const normalizeSlug = (name) => {
    return name.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')
}

export const generateSlug = async (name, exclude_id = null) => {

    const base_slug = normalizeSlug(name)
    let slug = base_slug
    let suffix = 0

    while (await Business.exists({
        slug,
        ...(exclude_id && { _id: { $ne: exclude_id } }),
    })) {
        suffix++
        slug = `${base_slug}-${suffix}`
    }

    return slug

}

export const getBusinessByIdentifier = async (identifier, { lean = true } = {}) => {

    const query = mongoose.isValidObjectId(identifier)
        ? Business.findById(identifier)
        : Business.findOne({ slug: identifier })

    query.populate('category', 'name')

    if (lean) {
        return query.lean({ virtuals: true })
    }

    return query

}

// Adds live_deals_count to each business: its specials that are active and not expired.
export const attachLiveDealsCount = async (businesses) => {

    if (!businesses?.length) return businesses

    const counts = await Special.aggregate([
        {
            $match: {
                business: { $in: businesses.map((business) => business._id) },
                is_active: true,
                expires_at: { $gt: new Date() },
            },
        },
        { $group: { _id: '$business', count: { $sum: 1 } } },
    ])

    const count_map = new Map(counts.map((item) => [String(item._id), item.count]))

    return businesses.map((business) => ({
        ...business,
        live_deals_count: count_map.get(String(business._id)) || 0,
    }))

}

export const isBusinessOwner = (business, user_id) => {
    const owner_id = business?.user?._id || business?.user
    return String(owner_id) === String(user_id)
}
