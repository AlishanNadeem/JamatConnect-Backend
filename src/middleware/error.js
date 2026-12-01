import logger from '../config/logger.js'

export const errorHandler = (err, req, res, next) => {

    logger.error(err)

    // Multer errors (e.g. file too large) are client errors.
    const status = err.status || (err.name === 'MulterError' ? 400 : 500)

    return res.status(status).json({
        success: false,
        message: err.message || 'Internal Server Error',
    })

}
