import cron from 'node-cron'
import logger from '../config/logger.js'
import { runBillboardCycle } from '../services/billboard.service.js'

const runBillboardJobs = async () => {
    try {
        const result = await runBillboardCycle()
        logger.info(
            `Billboard cycle: requeued=${result.requeued}, promoted=${result.promoted}`
        )
    } catch (error) {
        logger.error(`Billboard job error: ${error.message}`)
    }
}

export const startBillboardJob = () => {
    cron.schedule('0 0 * * *', runBillboardJobs, {
        timezone: 'UTC',
    })

    logger.info('Billboard cron scheduled for 00:00 UTC daily.')
}
