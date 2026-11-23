import dotenv from 'dotenv'
import app from './src/app.js'
import connectDB from './src/config/db.js'
import './src/config/firebase.js'
import logger from './src/config/logger.js'
import { makeFolders } from './src/helpers/folder.js'
import { startGestureMessageJob } from './src/jobs/gesture-message.job.js'
import { startMarketplaceExpiryJob } from './src/jobs/marketplace-expiry.job.js'
import { startSpecialExpiryJob } from './src/jobs/special-expiry.job.js'
import { startBillboardJob } from './src/jobs/billboard.job.js'

dotenv.config()

const PORT = process.env.PORT || 8080

const serverHandler = async () => {
    try {

        logger.info(`Server started 🚀 Running on port ${PORT}.`)

        await connectDB()
        makeFolders()
        startMarketplaceExpiryJob()
        startSpecialExpiryJob()
        startBillboardJob()
        startGestureMessageJob()

    } catch (e) {
        logger.error("Error while connecting server :: ", e)
        process.exit(1)
    }
}

app.listen(PORT, serverHandler)
