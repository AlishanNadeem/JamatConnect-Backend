import logger from '../config/logger.js'
import AdCreditPurchase, { AD_CREDIT_PURCHASE_STATUS } from '../models/adCreditPurchase.model.js'
import User from '../models/user.model.js'
import {
    applyAdCreditPurchase,
    getAdCreditPricing,
    getStripe,
    markAdCreditPurchaseFailed,
} from '../services/ad-credit.service.js'
import {
    applyBillboardPurchase,
    markBillboardPurchaseFailed,
} from '../services/billboard.service.js'

const MAX_QUANTITY = 100

export const getAdCreditBalance = async (req, res, next) => {
    try {
        const user = await User.findById(req.decoded.id).select('ad_credits')

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found.',
            })
        }

        const pricing = getAdCreditPricing()

        return res.status(200).json({
            success: true,
            message: 'Ad credit balance fetched successfully.',
            data: {
                ad_credits: user.ad_credits || 0,
                unit_price_cents: pricing.unit_price_cents,
                currency: pricing.currency,
            },
        })
    } catch (error) {
        logger.error(`Get Ad Credit Balance Error: ${error.message}`)
        next(error)
    }
}

export const createAdCreditPurchaseIntent = async (req, res, next) => {
    try {
        const quantity = Number(req.body?.quantity)

        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
            return res.status(400).json({
                success: false,
                message: `Quantity must be a whole number between 1 and ${MAX_QUANTITY}.`,
            })
        }

        const { unit_price_cents, currency } = getAdCreditPricing()
        const amount_cents = quantity * unit_price_cents
        const stripe = getStripe()

        const payment_intent = await stripe.paymentIntents.create({
            amount: amount_cents,
            currency,
            automatic_payment_methods: { enabled: true },
            metadata: {
                purpose: 'ad_credits',
                user_id: String(req.decoded.id),
                quantity: String(quantity),
            },
        })

        await AdCreditPurchase.create({
            user: req.decoded.id,
            quantity,
            amount_cents,
            currency,
            status: AD_CREDIT_PURCHASE_STATUS.PENDING,
            stripe_payment_intent_id: payment_intent.id,
        })

        return res.status(201).json({
            success: true,
            message: 'Payment started.',
            data: {
                client_secret: payment_intent.client_secret,
                payment_intent_id: payment_intent.id,
                quantity,
                unit_price_cents,
                amount_cents,
                currency,
            },
        })
    } catch (error) {
        logger.error(`Create Ad Credit Intent Error: ${error.message}`)

        if (error.status === 503) {
            return res.status(503).json({
                success: false,
                message: error.message,
            })
        }

        next(error)
    }
}

export const confirmAdCreditPurchase = async (req, res, next) => {
    try {
        const payment_intent_id = String(req.body?.payment_intent_id || '').trim()

        if (!payment_intent_id) {
            return res.status(400).json({
                success: false,
                message: 'Payment intent is required.',
            })
        }

        const purchase = await AdCreditPurchase.findOne({ stripe_payment_intent_id: payment_intent_id })

        if (!purchase || String(purchase.user) !== String(req.decoded.id)) {
            return res.status(404).json({
                success: false,
                message: 'Purchase not found.',
            })
        }

        const stripe = getStripe()
        const payment_intent = await stripe.paymentIntents.retrieve(payment_intent_id)

        if (payment_intent.metadata?.user_id !== String(req.decoded.id)) {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized.',
            })
        }

        if (payment_intent.status !== 'succeeded') {
            return res.status(400).json({
                success: false,
                message: 'Payment has not completed yet.',
            })
        }

        const result = await applyAdCreditPurchase(payment_intent)

        return res.status(200).json({
            success: true,
            message: result?.already_applied
                ? 'Ad credits were already added.'
                : 'Ad credits added successfully.',
            data: {
                ad_credits: result?.ad_credits ?? 0,
            },
        })
    } catch (error) {
        logger.error(`Confirm Ad Credit Purchase Error: ${error.message}`)
        next(error)
    }
}

export const adCreditWebhook = async (req, res) => {
    const signature = req.headers['stripe-signature']
    const secret = process.env.STRIPE_WEBHOOK_SECRET

    if (!secret) {
        return res.status(503).send('Webhook secret is not configured.')
    }

    let event

    try {
        const stripe = getStripe()
        event = stripe.webhooks.constructEvent(req.body, signature, secret)
    } catch (error) {
        logger.error(`Ad Credit Webhook Signature Error: ${error.message}`)
        return res.status(400).send(`Webhook Error: ${error.message}`)
    }

    try {
        if (event.type === 'payment_intent.succeeded') {
            const payment_intent = event.data.object
            const purpose = payment_intent.metadata?.purpose

            if (purpose === 'ad_credits') {
                await applyAdCreditPurchase(payment_intent)
            }

            if (purpose === 'billboard') {
                await applyBillboardPurchase(payment_intent)
            }
        }

        if (event.type === 'payment_intent.payment_failed') {
            const payment_intent = event.data.object
            const purpose = payment_intent.metadata?.purpose

            if (purpose === 'ad_credits') {
                await markAdCreditPurchaseFailed(payment_intent.id)
            }

            if (purpose === 'billboard') {
                await markBillboardPurchaseFailed(payment_intent.id)
            }
        }

        return res.status(200).json({ received: true })
    } catch (error) {
        logger.error(`Ad Credit Webhook Error: ${error.message}`)
        return res.status(500).json({ success: false, message: 'Webhook handler failed.' })
    }
}
