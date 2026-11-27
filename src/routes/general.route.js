import express from 'express'
import { getContent, getData, getHomeCounts, getVersion } from '../controllers/general.controller.js'
import { AuthVerifier } from '../middleware/auth.middleware.js'

const router = express.Router()

router.get('/home-counts', AuthVerifier, getHomeCounts)

router.get('/get-content', getContent)

router.get('/get-data', getData)

router.get('/version', getVersion)

export default router