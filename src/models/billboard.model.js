import mongoose from 'mongoose'
import mongooseLeanVirtuals from 'mongoose-lean-virtuals'
import { BILLBOARD_STATUS, ENUM_BILLBOARD_STATUS } from '../utils/index.js'

const billboard_schema = mongoose.Schema({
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
    status: {
        type: String,
        enum: ENUM_BILLBOARD_STATUS,
        required: true,
    },
    starts_at: {
        type: Date,
        default: null,
    },
    ends_at: {
        type: Date,
        default: null,
    },
    queue_order: {
        type: Number,
        required: true,
    },
    impressions: {
        type: Number,
        default: 0,
        min: 0,
    },
}, {
    id: false,
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
})

billboard_schema.index({ status: 1, ends_at: 1 })
billboard_schema.index({ status: 1, impressions: 1, createdAt: 1 })
billboard_schema.index({ status: 1, queue_order: 1 })
billboard_schema.index(
    { business: 1 },
    {
        unique: true,
        partialFilterExpression: {
            status: { $in: [BILLBOARD_STATUS.ACTIVE, BILLBOARD_STATUS.WAITLISTED] },
        },
    }
)

billboard_schema.plugin(mongooseLeanVirtuals)

const Billboard = mongoose.model('Billboard', billboard_schema)

export default Billboard
