import express from 'express'
import { downloadResume } from '../controllers/file.controller.js'

const router = express.Router()

router.get('/resume', downloadResume)

export default router
