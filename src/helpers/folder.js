import fs from 'fs'
import path from 'path'
import logger from '../config/logger.js'

// `uploads` is served publicly; `private` is never served and is only read through authorised routes.
const FOLDERS = {
    uploads: ['user', 'business-category', 'business', 'marketplace'],
    private: ['resume'],
}

const DELETABLE_ROOTS = Object.keys(FOLDERS)

export const makeFolders = () => {

    Object.entries(FOLDERS).forEach(([base, sub_folders]) => {

        const base_path = path.resolve(base)

        if (!fs.existsSync(base_path)) {
            fs.mkdirSync(base_path, { recursive: true })
        }

        sub_folders.forEach(folder => {
            const dirPath = path.join(base_path, folder)
            if (!fs.existsSync(dirPath)) {
                fs.mkdirSync(dirPath, { recursive: true })
            }
        })

    })

}

export const removeFiles = (files) => {
    try {

        if (!files) return

        const fileArray = Array.isArray(files) ? files : [files]

        for (const file of fileArray) {

            if (!file || typeof file !== "string") continue

            const root = file.replace(/\\/g, '/').split('/')[0]

            if (!DELETABLE_ROOTS.includes(root)) {
                logger.warn(`Skipped deleting file outside upload folders: ${file}`)
                continue
            }

            const file_path = path.resolve(file)

            if (fs.existsSync(file_path)) {
                fs.unlinkSync(file_path)
            }
        }

    } catch (error) {
        logger.error(`File deletion error: ${error.message}`)
    }
}