import mongoose from 'mongoose'
import resume_schema from './schemas/resume.schema.js'

const job_application_schema = mongoose.Schema({
    job: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Job',
        required: true,
    },
    business: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Business',
        required: true,
    },
    applicant: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    // Copy of the applicant's resume at the time they applied; later changes to their profile don't affect it.
    resume: {
        type: resume_schema,
        default: null,
    },
    // Optional note the applicant can leave for the employer when applying.
    message: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: null,
    },
}, {
    id: false,
    timestamps: true,
})

job_application_schema.index({ job: 1, applicant: 1 }, { unique: true })
job_application_schema.index({ business: 1, createdAt: -1 })
job_application_schema.index({ job: 1, createdAt: -1 })

const JobApplication = mongoose.model('JobApplication', job_application_schema)

export default JobApplication
