import express from 'express'
import {
    approveBusiness,
    createBusiness,
    deleteBusiness,
    getBusinessById,
    getBusinessRequestById,
    getBusinessRequests,
    getBusinesses,
    getMyBusinesses,
    recordBusinessView,
    rejectBusiness,
    toggleBusinessActive,
    updateBusiness,
} from '../controllers/business.controller.js'
import { createBusinessReviewById, deleteBusinessReviewById, getBusinessReviews, getReviewContextByBusinessId } from '../controllers/business-review.controller.js'
import {
    CREATE_BUSINESS_VALIDATOR,
    REJECT_BUSINESS_VALIDATOR,
    UPDATE_BUSINESS_VALIDATOR,
    UPSERT_BUSINESS_REVIEW_VALIDATOR,
} from '../helpers/validators.js'
import { AuthVerifier, OptionalAuthVerifier, RestrictAccess } from '../middleware/auth.middleware.js'
import upload from '../middleware/upload.middleware.js'
import validator from '../middleware/validator.js'
import { ROLES } from '../utils/index.js'

const router = express.Router()

router.get('/get', AuthVerifier, getBusinesses)

router.get('/my', AuthVerifier, RestrictAccess([ROLES.USER]), getMyBusinesses)

router.get('/requests', AuthVerifier, RestrictAccess([ROLES.ADMIN]), getBusinessRequests)

router.get('/requests/:id', AuthVerifier, RestrictAccess([ROLES.ADMIN]), getBusinessRequestById)

router.patch('/approve/:id', AuthVerifier, RestrictAccess([ROLES.ADMIN]), approveBusiness)

router.patch(
    '/reject/:id',
    AuthVerifier,
    RestrictAccess([ROLES.ADMIN]),
    validator(REJECT_BUSINESS_VALIDATOR),
    rejectBusiness
)

router.get('/get/:id', OptionalAuthVerifier, getBusinessById)

router.get('/reviews/:id', OptionalAuthVerifier, getBusinessReviews)

router.get('/review-context/:id', AuthVerifier, RestrictAccess([ROLES.USER]), getReviewContextByBusinessId)

router.post('/review/:id', AuthVerifier, RestrictAccess([ROLES.USER]), validator(UPSERT_BUSINESS_REVIEW_VALIDATOR), createBusinessReviewById)

router.delete('/review/:id', AuthVerifier, RestrictAccess([ROLES.USER]), deleteBusinessReviewById)

router.post('/view/:id', AuthVerifier, RestrictAccess([ROLES.USER]), recordBusinessView)

router.post('/create', AuthVerifier, RestrictAccess([ROLES.USER]), upload('business').fields([{ name: 'logo', maxCount: 1 }, { name: 'image', maxCount: 1 }]), validator(CREATE_BUSINESS_VALIDATOR), createBusiness)

router.patch('/update/:id', AuthVerifier, upload('business').fields([{ name: 'logo', maxCount: 1 }, { name: 'image', maxCount: 1 }]), validator(UPDATE_BUSINESS_VALIDATOR, { optional: true }), updateBusiness)

router.patch('/toggle-active/:id', AuthVerifier, toggleBusinessActive)

router.delete('/delete/:id', AuthVerifier, deleteBusiness)

export default router
