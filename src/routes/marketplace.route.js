import express from 'express'
import { createMarketplace, deleteMarketplace, getMarketplaceById, getMarketplaces, getMyMarketplaces, renewMarketplace, toggleMarketplaceActive, updateMarketplace } from '../controllers/marketplace.controller.js'
import { CREATE_MARKETPLACE_VALIDATOR, UPDATE_MARKETPLACE_VALIDATOR } from '../helpers/validators.js'
import { AuthVerifier, OptionalAuthVerifier, RestrictAccess } from '../middleware/auth.middleware.js'
import upload from '../middleware/upload.middleware.js'
import validator from '../middleware/validator.js'
import { MARKETPLACE_MAX_IMAGES, ROLES } from '../utils/index.js'

const router = express.Router()

// `images` holds the photos; `image` is still accepted from older app builds.
const listingImages = () => upload('marketplace').fields([
    { name: 'image', maxCount: 1 },
    { name: 'images', maxCount: MARKETPLACE_MAX_IMAGES },
])

router.get('/get', AuthVerifier, getMarketplaces)

router.get('/my', AuthVerifier, RestrictAccess([ROLES.USER]), getMyMarketplaces)

router.get('/get/:id', OptionalAuthVerifier, getMarketplaceById)

router.post('/create', AuthVerifier, RestrictAccess([ROLES.USER]), listingImages(), validator(CREATE_MARKETPLACE_VALIDATOR), createMarketplace)

router.patch('/update/:id', AuthVerifier, listingImages(), validator(UPDATE_MARKETPLACE_VALIDATOR, { optional: true }), updateMarketplace)

router.patch('/renew/:id', AuthVerifier, renewMarketplace)

router.patch('/toggle-active/:id', AuthVerifier, toggleMarketplaceActive)

router.delete('/delete/:id', AuthVerifier, deleteMarketplace)

export default router
