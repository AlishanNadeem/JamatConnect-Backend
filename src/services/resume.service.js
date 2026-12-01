import fs from 'fs'
import jwt from 'jsonwebtoken'
import { removeFiles } from '../helpers/folder.js'
import JobApplication from '../models/job-application.model.js'
import User from '../models/user.model.js'

const RESUME_LINK_EXPIRY = '10m'

// Kept apart from login tokens so a resume link can never be used to authenticate.
const getLinkSecret = () => `${process.env.JWT_SECRET_KEY}:resume-link`

export const RESUME_MAX_SIZE = 5 * 1024 * 1024
export const RESUME_MIME_TYPES = ['application/pdf']

// Metadata only: the file path stays on the server.
export const toResumeInfo = (resume) => {
    if (!resume?.path) return null
    return {
        name: resume.name,
        size: resume.size,
        uploaded_at: resume.uploaded_at,
    }
}

// The mime type is whatever the client claims, so also check the file starts with the PDF signature.
export const isPdfFile = async (file_path) => {
    try {
        const handle = await fs.promises.open(file_path, 'r')
        const buffer = Buffer.alloc(5)
        await handle.read(buffer, 0, 5, 0)
        await handle.close()
        return buffer.toString('ascii') === '%PDF-'
    } catch {
        return false
    }
}

export const buildResumeFromFile = (file) => ({
    path: file.path.replace(/\\/g, '/'),
    name: file.originalname,
    size: file.size,
    uploaded_at: new Date(),
})

/**
 * A short-lived link that streams the file without an auth header, so the app can hand it to the OS viewer.
 */
export const createResumeLink = (resume) => {

    const token = jwt.sign(
        { path: resume.path, name: resume.name },
        getLinkSecret(),
        { expiresIn: RESUME_LINK_EXPIRY },
    )

    return `${process.env.BASE_URL}${process.env.APP_NAME}/v1/api/file/resume?token=${encodeURIComponent(token)}`

}

export const verifyResumeLink = (token) => jwt.verify(token, getLinkSecret())

/**
 * Applications keep a copy of the resume that was sent, which may share its file with the user's
 * current resume or with other applications. Only delete the file once nothing points at it.
 */
export const removeResumeIfUnused = async (paths) => {

    const unique_paths = [...new Set((Array.isArray(paths) ? paths : [paths]).filter(Boolean))]

    for (const path of unique_paths) {

        const [used_by_user, used_by_application] = await Promise.all([
            User.exists({ 'resume.path': path }),
            JobApplication.exists({ 'resume.path': path }),
        ])

        if (!used_by_user && !used_by_application) removeFiles(path)

    }

}
