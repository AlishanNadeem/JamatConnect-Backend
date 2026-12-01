import mongoose from 'mongoose'
import mongooseLeanVirtuals from 'mongoose-lean-virtuals'

export const AD_CREDIT_TX_TYPES = ['purchase', 'spend', 'adjust']

const ad_credit_transaction_schema = mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    type: {
        type: String,
        enum: AD_CREDIT_TX_TYPES,
        required: true,
    },
    amount: {
        type: Number,
        required: true,
    },
    balance_after: {
        type: Number,
        required: true,
        min: 0,
    },
    special: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Special',
        default: null,
    },
    business: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Business',
        default: null,
    },
    stripe_payment_intent_id: {
        type: String,
        default: null,
    },
    note: {
        type: String,
        default: '',
        trim: true,
    },
}, {
    id: false,
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
})

ad_credit_transaction_schema.index({ user: 1, createdAt: -1 })
ad_credit_transaction_schema.index({ stripe_payment_intent_id: 1 }, { sparse: true })

ad_credit_transaction_schema.plugin(mongooseLeanVirtuals)

const AdCreditTransaction = mongoose.model('AdCreditTransaction', ad_credit_transaction_schema)

export default AdCreditTransaction
