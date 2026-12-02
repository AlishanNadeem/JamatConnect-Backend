import mongoose from 'mongoose'
import mongooseLeanVirtuals from 'mongoose-lean-virtuals'

export const BILLBOARD_PURCHASE_STATUS = {
    PENDING: 'pending',
    SUCCEEDED: 'succeeded',
    FAILED: 'failed',
}

const billboard_purchase_schema = mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    business: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Business',
        required: true,
    },
    special: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Special',
        required: true,
    },
    amount_cents: {
        type: Number,
        required: true,
        min: 1,
    },
    currency: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
    },
    status: {
        type: String,
        enum: Object.values(BILLBOARD_PURCHASE_STATUS),
        default: BILLBOARD_PURCHASE_STATUS.PENDING,
    },
    stripe_payment_intent_id: {
        type: String,
        required: true,
    },
    billboard: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Billboard',
        default: null,
    },
}, {
    id: false,
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
})

billboard_purchase_schema.index({ stripe_payment_intent_id: 1 }, { unique: true })
billboard_purchase_schema.index({ user: 1, createdAt: -1 })
billboard_purchase_schema.index({ business: 1, createdAt: -1 })

billboard_purchase_schema.plugin(mongooseLeanVirtuals)

const BillboardPurchase = mongoose.model('BillboardPurchase', billboard_purchase_schema)

export default BillboardPurchase
