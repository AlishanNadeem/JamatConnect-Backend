import mongoose from 'mongoose'
import mongooseLeanVirtuals from 'mongoose-lean-virtuals'

export const AD_CREDIT_PURCHASE_STATUS = {
    PENDING: 'pending',
    SUCCEEDED: 'succeeded',
    FAILED: 'failed',
}

const ad_credit_purchase_schema = mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    quantity: {
        type: Number,
        required: true,
        min: 1,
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
        enum: Object.values(AD_CREDIT_PURCHASE_STATUS),
        default: AD_CREDIT_PURCHASE_STATUS.PENDING,
    },
    stripe_payment_intent_id: {
        type: String,
        required: true,
    },
}, {
    id: false,
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
})

ad_credit_purchase_schema.index({ stripe_payment_intent_id: 1 }, { unique: true })
ad_credit_purchase_schema.index({ user: 1, createdAt: -1 })

ad_credit_purchase_schema.plugin(mongooseLeanVirtuals)

const AdCreditPurchase = mongoose.model('AdCreditPurchase', ad_credit_purchase_schema)

export default AdCreditPurchase
