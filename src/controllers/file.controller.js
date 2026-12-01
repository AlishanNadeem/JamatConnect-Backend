import fs from 'fs'
import path from 'path'
import logger from '../config/logger.js'
import { verifyResumeLink } from '../services/resume.service.js'

const PRIVATE_RESUME_ROOT = path.resolve('private', 'resume')

// Streams a resume from a short-lived signed link (see createResumeLink). No auth header needed,
// so the app can open it in the device's PDF viewer.
export const downloadResume = async (req, res, next) => {
    try {

        const { token } = req.query

        if (!token) {
            return res.status(400).json({
                success: false,
                message: 'Link is missing a token.',
            })
        }

        let payload

        try {
            payload = verifyResumeLink(token)
        } catch {
            return res.status(401).json({
                success: false,
                message: 'This link has expired. Please open the resume again.',
            })
        }

        const file_path = path.resolve(payload.path)

        if (!file_path.startsWith(PRIVATE_RESUME_ROOT + path.sep) || !fs.existsSync(file_path)) {
            return res.status(404).json({
                success: false,
                message: 'Resume not found.',
            })
        }

        const file_name = (payload.name || 'resume.pdf').replace(/["\r\n]/g, '')

        res.setHeader('Content-Type', 'application/pdf')
        res.setHeader('Content-Disposition', `inline; filename="${file_name}"`)
        res.setHeader('Cache-Control', 'private, no-store')

        return res.sendFile(file_path)

    } catch (error) {
        logger.error(`Download Resume Error: ${error.message}`)
        next(error)
    }
}
