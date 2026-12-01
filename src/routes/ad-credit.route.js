import express from 'express'
import {
    confirmAdCreditPurchase,
    createAdCreditPurchaseIntent,
    getAdCreditBalance,
} from '../controllers/ad-credit.controller.js'
import { AuthVerifier, RestrictAccess } from '../middleware/auth.middleware.js'
import { ROLES } from '../utils/index.js'

const router = express.Router()

router.get('/balance', AuthVerifier, RestrictAccess([ROLES.USER]), getAdCreditBalance)

router.post('/purchase-intent', AuthVerifier, RestrictAccess([ROLES.USER]), createAdCreditPurchaseIntent)

router.post('/confirm', AuthVerifier, RestrictAccess([ROLES.USER]), confirmAdCreditPurchase)

export default router
