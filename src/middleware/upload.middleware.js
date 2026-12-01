import multer from 'multer'
import path from 'path'

const makeStorage = (folder_name = '', base_folder = 'uploads') =>
    multer.diskStorage({
        destination: (req, file, cb) => {
            try {

                const folder_path = folder_name
                    ? `${base_folder}/${folder_name}`
                    : base_folder

                cb(null, folder_path)

            } catch (err) {
                cb(err)
            }
        },
        filename: (req, file, cb) => {
            const ext = path.extname(file.originalname)
            const filename = `${Date.now()}-${Math.random()
                .toString(36)
                .substring(2, 8)}${ext}`
            cb(null, filename)
        },
    })

/**
 * @param {string} folder_name sub folder to store files in
 * @param {object} options
 * @param {string} options.base_folder 'uploads' (publicly served) or 'private'
 * @param {string[]} options.allowed_types allowed mime types; empty allows any
 * @param {string} options.type_error message returned when the type is not allowed
 * @param {number} options.max_size max file size in bytes
 */
const upload = (folder_name = '', options = {}) => {

    const {
        base_folder = 'uploads',
        allowed_types = [],
        type_error = 'This file type is not allowed.',
        max_size = 10 * 1024 * 1024,
    } = options

    const storage = makeStorage(folder_name, base_folder)

    return multer({
        storage,
        limits: { fileSize: max_size },
        fileFilter: (req, file, cb) => {

            if (allowed_types.length && !allowed_types.includes(file.mimetype)) {
                const error = new Error(type_error)
                error.status = 400
                return cb(error)
            }

            cb(null, true)

        },
    })

}

export default upload
