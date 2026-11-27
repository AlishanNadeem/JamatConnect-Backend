import express from 'express'
import {
    claimBillboard,
    getActiveBillboard,
    getActiveBillboards,
    getMyBillboard,
} from '../controllers/billboard.controller.js'
import { CLAIM_BILLBOARD_VALIDATOR } from '../helpers/validators.js'
import { AuthVerifier, RestrictAccess } from '../middleware/auth.middleware.js'
import validator from '../middleware/validator.js'
import { ROLES } from '../utils/index.js'

const router = express.Router()

router.get('/active', AuthVerifier, getActiveBillboard)

router.get('/active-all', AuthVerifier, getActiveBillboards)

router.get('/my', AuthVerifier, RestrictAccess([ROLES.USER]), getMyBillboard)

router.post('/claim', AuthVerifier, RestrictAccess([ROLES.USER]), validator(CLAIM_BILLBOARD_VALIDATOR), claimBillboard)

export default router
