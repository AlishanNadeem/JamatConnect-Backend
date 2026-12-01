import mongoose from 'mongoose'
import mongooseLeanVirtuals from 'mongoose-lean-virtuals'

const service_schema = mongoose.Schema({
    business: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Business',
        required: true,
    },
    name: {
        type: String,
        required: true,
        trim: true,
    },
    description: {
        type: String,
        required: true,
        trim: true,
    },
    price: {
        type: Number,
        required: true,
        min: 0,
    },
    is_active: {
        type: Boolean,
        default: true,
    },
}, {
    id: false,
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
})

service_schema.virtual('formatted_price').get(function () {
    if (this.price === null || this.price === undefined) return null

    return new Intl.NumberFormat('en-AU', {
        style: 'currency',
        currency: 'AUD',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    }).format(this.price)
})

service_schema.index({ business: 1, createdAt: -1 })
service_schema.index({ business: 1, is_active: 1 })

service_schema.plugin(mongooseLeanVirtuals)

const Service = mongoose.model('Service', service_schema)

export default Service
