import { encryptData } from "../helpers/encryption.js"
import crypto from 'crypto'

const CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

export const AUTH_TYPES = {
    EMAIL: "email",
    GOOGLE: "google",
    APPLE: "apple",
}

export const ENUM_AUTH_TYPES = Object.values(AUTH_TYPES)

export const GENDERS = {
    MALE: "male",
    FEMALE: "female",
    OTHER: "other"
}

export const ENUM_GENDERS = Object.values(GENDERS)

export const generatePassword = (length = 16) => {
    return Array.from(
        { length },
        () => CHARSET[crypto.randomInt(0, CHARSET.length)]
    ).join('')
}

export const generateOtp = async (length = 6) => {

    if (length < 4 || length > 10) {
        throw new Error('OTP length must be between 4 and 10 digits')
    }

    const otp = Array.from({ length }, () => Math.floor(Math.random() * 10)).join('')
    const hashed = await encryptData(otp)

    return { otp, hashed }

}

export const searchRegex = (text, exact = false) => {

    if (!text) return /.*/

    const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

    const pattern = exact ? `^${escaped}$` : escaped

    return new RegExp(pattern, 'i')

}

export const buildDateRangeQuery = (from_date, to_date) => {

    if (!from_date && !to_date) return undefined

    const condition = {}

    if (from_date) condition['$gte'] = new Date(from_date)
    if (to_date) condition['$lte'] = new Date(to_date)

    return condition

}

// Legacy placeholder path; new users get no image. Kept so old records are treated as "no image".
export const DUMMY_USER_IMAGE_PATH = "uploads/user/dummy.jpg"

export const ROLES = {
    ADMIN: "admin",
    USER: "user"
}

export const ENUM_ROLES = Object.values(ROLES)

export const isAdmin = (role) => role === ROLES.ADMIN

export const LOGIN_LOG_EVENTS = {
    LOGIN_SUCCESS: "login_success",
    LOGIN_FAILED: "login_failed",
    LOGOUT: "logout",
}

export const ENUM_LOGIN_LOG_EVENTS = Object.values(LOGIN_LOG_EVENTS)

export const LOGIN_FAILURE_REASONS = {
    INVALID_CREDENTIALS: "invalid_credentials",
    INACTIVE: "inactive",
    UNAUTHORIZED: "unauthorized",
}

export const ENUM_LOGIN_FAILURE_REASONS = Object.values(LOGIN_FAILURE_REASONS)

export const BUSINESS_STATUS = {
    DRAFT: "draft",
    PENDING: "pending",
    APPROVED: "approved",
    REJECTED: "rejected",
}

export const ENUM_BUSINESS_STATUS = Object.values(BUSINESS_STATUS)

export const BUSINESS_DAYS = {
    MONDAY: "monday",
    TUESDAY: "tuesday",
    WEDNESDAY: "wednesday",
    THURSDAY: "thursday",
    FRIDAY: "friday",
    SATURDAY: "saturday",
    SUNDAY: "sunday",
}

export const ENUM_BUSINESS_DAYS = Object.values(BUSINESS_DAYS)

export const MARKETPLACE_LISTING_DAYS = 30

export const getMarketplaceExpiryDate = () => {
    const expires_at = new Date()
    expires_at.setDate(expires_at.getDate() + MARKETPLACE_LISTING_DAYS)
    expires_at.setHours(0, 0, 0, 0)
    return expires_at
}

export const SPECIAL_DURATION_DAYS = 30
export const SPECIAL_EDIT_WINDOW_HOURS = 24
export const REDEMPTION_CODE_LENGTH = 8

export const getSpecialExpiryDate = () => {
    const expires_at = new Date()
    expires_at.setDate(expires_at.getDate() + SPECIAL_DURATION_DAYS)
    expires_at.setHours(0, 0, 0, 0)
    return expires_at
}

export const isWithinSpecialEditWindow = (created_at) => {
    if (!created_at) return false
    const created = created_at instanceof Date ? created_at : new Date(created_at)
    const window_ms = SPECIAL_EDIT_WINDOW_HOURS * 60 * 60 * 1000
    return Date.now() - created.getTime() <= window_ms
}

export const generateRedemptionCode = (length = REDEMPTION_CODE_LENGTH) => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    return Array.from({ length }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join('')
}

export const BILLBOARD_ACTIVE_LIMIT = 6

export const MARKETPLACE_MAX_IMAGES = 10
export const BILLBOARD_DURATION_DAYS = 30

export const BILLBOARD_STATUS = {
    ACTIVE: 'active',
    WAITLISTED: 'waitlisted',
}

export const ENUM_BILLBOARD_STATUS = Object.values(BILLBOARD_STATUS)

export const getBillboardTermDates = (from = new Date()) => {
    const starts_at = new Date(from)
    const ends_at = new Date(from)
    ends_at.setDate(ends_at.getDate() + BILLBOARD_DURATION_DAYS)
    ends_at.setHours(0, 0, 0, 0)
    return { starts_at, ends_at }
}

export const EMPLOYMENT_TYPES = {
    FULL_TIME: "full_time",
    PART_TIME: "part_time",
    CASUAL: "casual",
    CONTRACT: "contract",
    TEMPORARY: "temporary",
    INTERNSHIP: "internship",
    VOLUNTEER: "volunteer",
}

export const ENUM_EMPLOYMENT_TYPES = Object.values(EMPLOYMENT_TYPES)

export const EMPLOYMENT_TYPE_OPTIONS = [
    { label: "Full-time", value: EMPLOYMENT_TYPES.FULL_TIME },
    { label: "Part-time", value: EMPLOYMENT_TYPES.PART_TIME },
    { label: "Casual", value: EMPLOYMENT_TYPES.CASUAL },
    { label: "Contract", value: EMPLOYMENT_TYPES.CONTRACT },
    { label: "Temporary", value: EMPLOYMENT_TYPES.TEMPORARY },
    { label: "Internship", value: EMPLOYMENT_TYPES.INTERNSHIP },
    { label: "Volunteer", value: EMPLOYMENT_TYPES.VOLUNTEER },
]

export const WORKPLACE_TYPES = {
    ONSITE: "onsite",
    REMOTE: "remote",
    HYBRID: "hybrid",
}

export const ENUM_WORKPLACE_TYPES = Object.values(WORKPLACE_TYPES)

export const WORKPLACE_TYPE_OPTIONS = [
    { label: "On-site", value: WORKPLACE_TYPES.ONSITE },
    { label: "Remote", value: WORKPLACE_TYPES.REMOTE },
    { label: "Hybrid", value: WORKPLACE_TYPES.HYBRID },
]

export const NOTIFICATION_TYPES = {
    REFERRAL_JOINED: 'referral_joined',
    JOB_APPLICATION: 'job_application',
    MARKETPLACE_EXPIRED: 'marketplace_expired',
    MARKETPLACE_EXPIRY_REMINDER: 'marketplace_expiry_reminder',
    DAILY_GESTURE: 'daily_gesture',
    BUSINESS_APPROVED: 'business_approved',
    BUSINESS_REJECTED: 'business_rejected',
    BUSINESS_REVIEW: 'business_review',
    GENERAL: 'general',
}

export const ENUM_NOTIFICATION_TYPES = Object.values(NOTIFICATION_TYPES)

export const REDEMPTION_STATUS = {
    ACTIVE: 'active',
    USED: 'used',
    EXPIRED: 'expired',
}

export const ENUM_REDEMPTION_STATUS = Object.values(REDEMPTION_STATUS)

export const getMediaUrl = (path) => {

    // Older users still have the legacy placeholder saved; treat it as "no image" so the app shows initials.
    if (!path || path === DUMMY_USER_IMAGE_PATH) return null

    const normalized_path = path.replace(/\\/g, '/')

    if (normalized_path.startsWith('http')) return normalized_path

    return `${process.env.BASE_URL}${normalized_path}`

}
