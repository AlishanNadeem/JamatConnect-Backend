import mongoose from 'mongoose'

// A stored resume file. `path` points inside the private folder and is never served directly.
const resume_schema = mongoose.Schema({
    path: {
        type: String,
        required: true,
    },
    name: {
        type: String,
        trim: true,
    },
    size: {
        type: Number,
    },
    uploaded_at: {
        type: Date,
        default: Date.now,
    },
}, {
    _id: false,
})

export default resume_schema
