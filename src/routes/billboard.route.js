import express from 'express'
import {
    claimBillboard,
    confirmBillboardPurchase,
    createBillboardPurchaseIntent,
    getActiveBillboard,
    getActiveBillboards,
    getBillboardPricingInfo,
    getMyBillboard,
} from '../controllers/billboard.controller.js'
import {
    CLAIM_BILLBOARD_VALIDATOR,
    CONFIRM_BILLBOARD_PURCHASE_VALIDATOR,
} from '../helpers/validators.js'
import { AuthVerifier, RestrictAccess } from '../middleware/auth.middleware.js'
import validator from '../middleware/validator.js'
import { ROLES } from '../utils/index.js'

const router = express.Router()

router.get('/active', AuthVerifier, getActiveBillboard)

router.get('/active-all', AuthVerifier, getActiveBillboards)

router.get('/pricing', AuthVerifier, RestrictAccess([ROLES.USER]), getBillboardPricingInfo)

router.get('/my', AuthVerifier, RestrictAccess([ROLES.USER]), getMyBillboard)

router.post(
    '/purchase-intent',
    AuthVerifier,
    RestrictAccess([ROLES.USER]),
    validator(CLAIM_BILLBOARD_VALIDATOR),
    createBillboardPurchaseIntent,
)

router.post(
    '/confirm',
    AuthVerifier,
    RestrictAccess([ROLES.USER]),
    validator(CONFIRM_BILLBOARD_PURCHASE_VALIDATOR),
    confirmBillboardPurchase,
)

router.post('/claim', AuthVerifier, RestrictAccess([ROLES.USER]), validator(CLAIM_BILLBOARD_VALIDATOR), claimBillboard)

export default router
