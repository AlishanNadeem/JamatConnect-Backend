import mongoose from 'mongoose'
import Stripe from 'stripe'
import logger from '../config/logger.js'
import AdCreditPurchase, { AD_CREDIT_PURCHASE_STATUS } from '../models/adCreditPurchase.model.js'
import AdCreditTransaction from '../models/adCreditTransaction.model.js'
import User from '../models/user.model.js'

export const AD_CREDITS_REQUIRED = 'AD_CREDITS_REQUIRED'

const DEFAULT_UNIT_PRICE_CENTS = 199
const DEFAULT_CURRENCY = 'aud'

export const getAdCreditPricing = () => {
    const parsed = Number(process.env.AD_CREDIT_UNIT_PRICE_CENTS)
    const unit_price_cents = Number.isFinite(parsed) && parsed > 0
        ? Math.round(parsed)
        : DEFAULT_UNIT_PRICE_CENTS
    const currency = String(process.env.AD_CREDIT_CURRENCY || DEFAULT_CURRENCY).toLowerCase()

    return { unit_price_cents, currency }
}

let stripe_client = null

export const getStripe = () => {
    if (!process.env.STRIPE_SECRET_KEY) {
        const error = new Error('Stripe is not configured.')
        error.status = 503
        throw error
    }

    if (!stripe_client) {
        stripe_client = new Stripe(process.env.STRIPE_SECRET_KEY)
    }

    return stripe_client
}

const withSession = (session, options = {}) => (
    session ? { ...options, session } : options
)

const isTransactionUnsupported = (error) => (
    /replica set|Transaction numbers are only allowed/i.test(String(error?.message || ''))
)

export const runInTransaction = async (work) => {
    const session = await mongoose.startSession()

    try {
        session.startTransaction()
        const result = await work(session)
        await session.commitTransaction()
        return result
    } catch (error) {
        await session.abortTransaction().catch(() => {})

        if (isTransactionUnsupported(error)) {
            logger.warn('Mongo transactions unavailable; applying ad credits without a session.')
            return work(null)
        }

        throw error
    } finally {
        session.endSession()
    }
}

export const applyAdCreditPurchase = async (payment_intent) => {
    const payment_intent_id = payment_intent?.id
    const quantity = Number(payment_intent?.metadata?.quantity)
    const user_id = payment_intent?.metadata?.user_id

    if (!payment_intent_id || !user_id || !Number.isInteger(quantity) || quantity < 1) {
        return null
    }

    const existing = await AdCreditPurchase.findOne({ stripe_payment_intent_id: payment_intent_id })

    if (existing?.status === AD_CREDIT_PURCHASE_STATUS.SUCCEEDED) {
        const user = await User.findById(user_id).select('ad_credits')
        return {
            ad_credits: user?.ad_credits ?? 0,
            already_applied: true,
        }
    }

    return runInTransaction(async (session) => {
        const claimed = await AdCreditPurchase.findOneAndUpdate(
            {
                stripe_payment_intent_id: payment_intent_id,
                status: AD_CREDIT_PURCHASE_STATUS.PENDING,
            },
            {
                $set: {
                    status: AD_CREDIT_PURCHASE_STATUS.SUCCEEDED,
                    amount_cents: payment_intent.amount,
                    currency: payment_intent.currency,
                    quantity,
                    user: user_id,
                },
            },
            withSession(session, { new: true }),
        )

        if (!claimed) {
            const user = await User.findById(user_id).select('ad_credits')
            return {
                ad_credits: user?.ad_credits ?? 0,
                already_applied: true,
            }
        }

        const user = await User.findByIdAndUpdate(
            user_id,
            { $inc: { ad_credits: quantity } },
            withSession(session, { new: true }),
        )

        await AdCreditTransaction.create([{
            user: user_id,
            type: 'purchase',
            amount: quantity,
            balance_after: user.ad_credits,
            stripe_payment_intent_id: payment_intent_id,
            note: `Purchased ${quantity} ad credit${quantity === 1 ? '' : 's'}`,
        }], withSession(session))

        return {
            ad_credits: user.ad_credits,
            already_applied: false,
        }
    })
}

export const markAdCreditPurchaseFailed = async (payment_intent_id) => {
    if (!payment_intent_id) return

    await AdCreditPurchase.findOneAndUpdate(
        {
            stripe_payment_intent_id: payment_intent_id,
            status: AD_CREDIT_PURCHASE_STATUS.PENDING,
        },
        { $set: { status: AD_CREDIT_PURCHASE_STATUS.FAILED } },
    )
}

export const spendAdCredit = async ({ user_id, business_id, special_id = null }) => {
    return runInTransaction(async (session) => {
        const user = await User.findOneAndUpdate(
            { _id: user_id, ad_credits: { $gte: 1 } },
            { $inc: { ad_credits: -1 } },
            withSession(session, { new: true }),
        )

        if (!user) {
            const error = new Error('You need 1 ad credit to post another special while one is already live.')
            error.code = AD_CREDITS_REQUIRED
            error.status = 400
            throw error
        }

        const [transaction] = await AdCreditTransaction.create([{
            user: user_id,
            type: 'spend',
            amount: -1,
            balance_after: user.ad_credits,
            special: special_id,
            business: business_id,
            note: 'Posted an extra special',
        }], withSession(session))

        return {
            ad_credits: user.ad_credits,
            transaction_id: transaction._id,
        }
    })
}

export const refundAdCredit = async ({ user_id, business_id = null, note }) => {
    const user = await User.findByIdAndUpdate(
        user_id,
        { $inc: { ad_credits: 1 } },
        { new: true },
    )

    if (!user) return null

    await AdCreditTransaction.create({
        user: user_id,
        type: 'adjust',
        amount: 1,
        balance_after: user.ad_credits,
        business: business_id,
        note: note || 'Ad credit returned',
    })

    return user.ad_credits
}

export const creditsRequiredResponse = (res) => res.status(400).json({
    success: false,
    code: AD_CREDITS_REQUIRED,
    message: 'You need 1 ad credit to post another special while one is already live.',
})
