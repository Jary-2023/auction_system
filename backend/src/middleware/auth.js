const { USER_ROLES } = require('../constants');
const { resolveAuthenticatedUser } = require('../services/authService');
const { MIN_SELLER_DEPOSIT, getSellerDepositShortfall } = require('../services/sellerDepositService');
const { HttpError } = require('../utils/httpError');

async function requireAuth(req, _res, next) {
    try {
        const header = req.headers.authorization || '';
        const token = header.startsWith('Bearer ') ? header.slice(7) : null;
        req.user = await resolveAuthenticatedUser(token);
        next();
    } catch (error) {
        next(error);
    }
}

function requireMerchantAdmin(req, _res, next) {
    const sellerDepositAmount = Number(req.user?.sellerDepositAmount || 0);
    if (!req.user || req.user.role !== USER_ROLES.MERCHANT_ADMIN || sellerDepositAmount < MIN_SELLER_DEPOSIT) {
        const error = new HttpError(403, '商家保证金不足 5 万元，请先补缴保证金后再使用商家功能。', 'SELLER_DEPOSIT_REQUIRED');
        error.details = {
            requiredAmount: MIN_SELLER_DEPOSIT,
            currentAmount: sellerDepositAmount,
            shortfallAmount: getSellerDepositShortfall(sellerDepositAmount),
            redirectPath: '/merchant-apply'
        };
        next(error);
        return;
    }
    next();
}

function requirePlatformAdmin(req, _res, next) {
    if (!req.user || req.user.role !== USER_ROLES.PLATFORM_ADMIN) {
        next(new HttpError(403, 'platform admin role required', 'PLATFORM_ADMIN_REQUIRED'));
        return;
    }
    next();
}

module.exports = {
    requireAuth,
    requireMerchantAdmin,
    requirePlatformAdmin
};
