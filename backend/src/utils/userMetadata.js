function parseUserMetadata(user) {
    if (!user?.sellerApplicationPayload) {
        return {};
    }

    try {
        const parsed = JSON.parse(user.sellerApplicationPayload);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_error) {
        return {};
    }
}

async function updateUserMetadata(user, updater) {
    const current = parseUserMetadata(user);
    const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
    user.sellerApplicationPayload = JSON.stringify(next);
    await user.save();
    return next;
}

function getMerchantScopedUserMeta(metadata, merchantId) {
    const merchantKey = String(merchantId);
    const merchantData = metadata.merchantUserOps && typeof metadata.merchantUserOps === 'object'
        ? metadata.merchantUserOps[merchantKey]
        : null;
    return merchantData && typeof merchantData === 'object' ? merchantData : {};
}

module.exports = {
    parseUserMetadata,
    updateUserMetadata,
    getMerchantScopedUserMeta
};
