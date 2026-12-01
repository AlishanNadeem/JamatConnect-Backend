export const isServiceOwner = (service_business_user_id, user_id) => {
    return String(service_business_user_id) === String(user_id)
}
