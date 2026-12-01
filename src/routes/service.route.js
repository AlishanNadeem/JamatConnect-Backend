import express from 'express'
import {
    createService,
    deleteService,
    getMyServices,
    getServiceById,
    getServicesByBusiness,
    toggleServiceActive,
    updateService,
} from '../controllers/service.controller.js'
import { CREATE_SERVICE_VALIDATOR, UPDATE_SERVICE_VALIDATOR } from '../helpers/validators.js'
import { AuthVerifier, RestrictAccess } from '../middleware/auth.middleware.js'
import validator from '../middleware/validator.js'
import { ROLES } from '../utils/index.js'

const router = express.Router()

router.get('/my', AuthVerifier, RestrictAccess([ROLES.USER]), getMyServices)

router.get('/business/:id', AuthVerifier, getServicesByBusiness)

router.get('/get/:id', AuthVerifier, getServiceById)

router.post('/create', AuthVerifier, RestrictAccess([ROLES.USER]), validator(CREATE_SERVICE_VALIDATOR), createService)

router.patch('/update/:id', AuthVerifier, RestrictAccess([ROLES.USER]), validator(UPDATE_SERVICE_VALIDATOR, { optional: true }), updateService)

router.patch('/toggle-active/:id', AuthVerifier, RestrictAccess([ROLES.USER]), toggleServiceActive)

router.delete('/delete/:id', AuthVerifier, RestrictAccess([ROLES.USER]), deleteService)

export default router
