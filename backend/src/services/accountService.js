const { User, MerchantProfile, DepositLedger } = require('../models');
const { USER_ROLES } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { buildApplicationQuote, getSellerRuleCatalog } = require('./sellerRuleService');
const { assignRole } = require('./accessControlService');
const { writeAuditLog } = require('./auditService');
const { MIN_SELLER_DEPOSIT } = require('./sellerDepositService');
const { refreshBidDepositSnapshotByUserId } = require('./bidDepositHoldService');

const DEFAULT_BID_DEPOSIT_TARGET = getSellerRuleCatalog().bidDepositDefault || 3000;

function getSellerRuleSummary() {
    const catalog = getSellerRuleCatalog();
    return {
        baseConditions: catalog.baseConditions || [],
        specialEnterpriseDeposits: (catalog.specialMerchantTypes || []).map((item) => ({
            merchantType: item.merchantType,
            depositAmount: item.depositAmount,
            serviceRateNote: item.serviceRateNote
        })),
        bidDepositDefault: DEFAULT_BID_DEPOSIT_TARGET
    };
}

function parseApplicationPayload(payload) {
    if (!payload) {
        return null;
    }
    if (typeof payload === 'string') {
        try {
            return JSON.parse(payload);
        } catch (_error) {
            return null;
        }
    }
    return payload;
}

function serializeUserAccount(user) {
    const sellerApplicationPayload = parseApplicationPayload(user.sellerApplicationPayload);
    const merchantProfile = user.merchantProfile
        ? {
            ...user.merchantProfile.toJSON(),
            avatarUrl: user.merchantProfile.avatarUrl || user.avatarUrl || ''
        }
        : null;

    return {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl || '',
        phone: user.phone || '',
        role: user.role,
        accountStatus: user.accountStatus,
        bidDepositBalance: Number(user.bidDepositBalance || 0),
        bidDepositFrozenAmount: Number(user.bidDepositFrozenAmount || 0),
        sellerDepositPaid: Boolean(user.sellerDepositPaid),
        sellerDepositAmount: Number(user.sellerDepositAmount || 0),
        sellerDepositRequiredAmount: MIN_SELLER_DEPOSIT,
        sellerDepositShortfallAmount: Math.max(0, MIN_SELLER_DEPOSIT - Number(user.sellerDepositAmount || 0)),
        sellerDepositQualified: Number(user.sellerDepositAmount || 0) >= MIN_SELLER_DEPOSIT,
        sellerApplicationStatus: user.sellerApplicationStatus || 'NONE',
        sellerApplicationPayload,
        sellerApplicationQuote: sellerApplicationPayload?.quote || null,
        sellerRuleSummary: getSellerRuleSummary(),
        merchantProfile
    };
}

async function getAccountProfile(userId) {
    const user = await User.findByPk(userId, {
        include: [{ model: MerchantProfile, as: 'merchantProfile' }]
    });
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    return serializeUserAccount(user);
}

async function topUpBidDeposit(userId, amount, paymentToken, paymentIdempotencyService) {
    if (!paymentToken) {
        throw new HttpError(400, 'paymentToken is required', 'PAYMENT_TOKEN_REQUIRED');
    }

    const user = await User.findByPk(userId);
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        throw new HttpError(400, 'invalid deposit amount', 'INVALID_DEPOSIT_AMOUNT');
    }

    const result = await paymentIdempotencyService.withExecution(paymentToken, null, async ({ tokenRecord, transaction }) => {
        const lockedUser = await User.findByPk(userId, {
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        lockedUser.bidDepositBalance = Number(lockedUser.bidDepositBalance || 0) + numericAmount;
        await lockedUser.save({ transaction });

        await DepositLedger.create({
            userId: lockedUser.id,
            businessKey: `${tokenRecord.businessKey}:ledger`,
            type: 'topup',
            amount: numericAmount,
            balanceAfter: Number(lockedUser.bidDepositBalance || 0),
            note: '竞拍保证金充值'
        }, { transaction });

        return serializeUserAccount(lockedUser);
    });
    await refreshBidDepositSnapshotByUserId(userId);
    return result;
}

async function submitSellerApplication(userId, payload) {
    const user = await User.findByPk(userId);
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    if (user.role === USER_ROLES.MERCHANT_ADMIN || user.sellerDepositPaid || user.sellerApplicationStatus === 'PAID') {
        throw new HttpError(409, 'merchant application is already completed for this account', 'SELLER_APPLICATION_ALREADY_COMPLETED');
    }

    const merchantType = String(payload?.merchantType || '').trim();
    const companyName = String(payload?.companyName || '').trim();
    const primaryCategory = String(payload?.primaryCategory || '').trim();
    const secondaryCategory = String(payload?.secondaryCategory || '').trim();

    if (!merchantType || !companyName || !primaryCategory || !secondaryCategory) {
        throw new HttpError(400, 'merchantType, companyName, primaryCategory and secondaryCategory are required', 'SELLER_APPLICATION_INVALID');
    }

    const quote = buildApplicationQuote({
        merchantType,
        primaryCategory,
        secondaryCategory
    });

    user.sellerApplicationStatus = 'SUBMITTED';
    user.sellerApplicationPayload = JSON.stringify({
        merchantType,
        companyName,
        primaryCategory,
        secondaryCategory,
        contactName: String(payload?.contactName || '').trim(),
        contactPhone: String(payload?.contactPhone || '').trim(),
        licenseNumber: String(payload?.licenseNumber || '').trim(),
        notes: String(payload?.notes || '').trim(),
        submittedAt: new Date().toISOString(),
        quote
    });
    await user.save();
    return serializeUserAccount(user);
}

async function paySellerDeposit(userId, amount, paymentToken, paymentIdempotencyService) {
    if (!paymentToken) {
        throw new HttpError(400, 'paymentToken is required', 'PAYMENT_TOKEN_REQUIRED');
    }

    const user = await User.findByPk(userId);
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    if (
        user.role !== USER_ROLES.MERCHANT_ADMIN
        && !['SUBMITTED', 'APPROVED', 'PAID'].includes(user.sellerApplicationStatus || 'NONE')
    ) {
        throw new HttpError(400, 'submit seller application first', 'SELLER_APPLICATION_REQUIRED');
    }

    const applicationPayload = parseApplicationPayload(user.sellerApplicationPayload);
    const requiredDeposit = Number(applicationPayload?.quote?.depositAmount || 0);
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        throw new HttpError(400, 'invalid deposit amount', 'INVALID_DEPOSIT_AMOUNT');
    }
    if (user.role !== USER_ROLES.MERCHANT_ADMIN && requiredDeposit > 0 && numericAmount < requiredDeposit) {
        throw new HttpError(400, `seller deposit must be at least ${requiredDeposit}`, 'SELLER_DEPOSIT_INSUFFICIENT');
    }

    return paymentIdempotencyService.withExecution(paymentToken, null, async ({ tokenRecord, transaction }) => {
        const lockedUser = await User.findByPk(userId, {
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        lockedUser.sellerDepositPaid = true;
        lockedUser.sellerDepositAmount = Number(lockedUser.sellerDepositAmount || 0) + numericAmount;
        lockedUser.sellerApplicationStatus = 'PAID';
        lockedUser.role = USER_ROLES.MERCHANT_ADMIN;
        await lockedUser.save({ transaction });

        await DepositLedger.create({
            userId: lockedUser.id,
            businessKey: `${tokenRecord.businessKey}:ledger`,
            type: 'seller_deposit',
            amount: numericAmount,
            balanceAfter: Number(lockedUser.sellerDepositAmount || 0),
            note: '商家保证金缴纳'
        }, { transaction });

        const [profile] = await MerchantProfile.findOrCreate({
            where: { userId: lockedUser.id },
            defaults: {
                userId: lockedUser.id,
                storeName: lockedUser.displayName,
                companyName: applicationPayload?.companyName || '',
                contactName: applicationPayload?.contactName || '',
                contactPhone: applicationPayload?.contactPhone || '',
                avatarUrl: lockedUser.avatarUrl || '',
                licenseNumber: applicationPayload?.licenseNumber || '',
                reviewStatus: 'approved'
            },
            transaction
        });

        if (!profile.avatarUrl && lockedUser.avatarUrl) {
            profile.avatarUrl = lockedUser.avatarUrl;
            await profile.save({ transaction });
        }

        await assignRole(lockedUser.id, 'merchant_admin', { transaction });
        await writeAuditLog({
            actorUserId: lockedUser.id,
            action: 'seller.deposit.pay',
            targetType: 'user',
            targetId: lockedUser.id,
            detail: { amount: numericAmount },
            transaction
        });

        return serializeUserAccount(lockedUser);
    });
}

async function updateMerchantProfile(userId, payload) {
    const user = await User.findByPk(userId, {
        include: [{ model: MerchantProfile, as: 'merchantProfile' }]
    });
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    if (user.role !== USER_ROLES.MERCHANT_ADMIN) {
        throw new HttpError(403, 'merchant admin role required', 'MERCHANT_ADMIN_REQUIRED');
    }

    const nextDisplayName = String(payload?.displayName || '').trim();
    const nextAvatarUrl = String(payload?.avatarUrl || user.avatarUrl || '').trim();
    if (!nextDisplayName) {
        throw new HttpError(400, 'displayName is required', 'INVALID_STORE_PROFILE');
    }

    const currentPayload = parseApplicationPayload(user.sellerApplicationPayload) || {};
    user.displayName = nextDisplayName;
    user.avatarUrl = nextAvatarUrl;
    user.sellerApplicationPayload = JSON.stringify({
        ...currentPayload,
        companyName: String(payload?.companyName || currentPayload.companyName || '').trim(),
        contactName: String(payload?.contactName || currentPayload.contactName || '').trim(),
        contactPhone: String(payload?.contactPhone || currentPayload.contactPhone || '').trim(),
        licenseNumber: String(payload?.licenseNumber || currentPayload.licenseNumber || '').trim(),
        notes: String(payload?.notes || currentPayload.notes || '').trim(),
        storeIntro: String(payload?.storeIntro || currentPayload.storeIntro || '').trim(),
        updatedAt: new Date().toISOString()
    });

    await user.save();
    const profile = user.merchantProfile || (await MerchantProfile.findOrCreate({
        where: { userId: user.id },
        defaults: {
            userId: user.id,
            storeName: nextDisplayName,
            companyName: String(payload?.companyName || '').trim(),
            contactName: String(payload?.contactName || '').trim(),
            contactPhone: String(payload?.contactPhone || '').trim(),
            avatarUrl: nextAvatarUrl,
            licenseNumber: String(payload?.licenseNumber || '').trim(),
            reviewStatus: 'approved'
        }
    }))[0];
    profile.storeName = nextDisplayName;
    profile.companyName = String(payload?.companyName || profile.companyName || '').trim();
    profile.contactName = String(payload?.contactName || profile.contactName || '').trim();
    profile.contactPhone = String(payload?.contactPhone || profile.contactPhone || '').trim();
    profile.avatarUrl = nextAvatarUrl;
    profile.licenseNumber = String(payload?.licenseNumber || profile.licenseNumber || '').trim();
    await profile.save();
    return serializeUserAccount(user);
}

async function updateUserProfile(userId, payload) {
    const user = await User.findByPk(userId, {
        include: [{ model: MerchantProfile, as: 'merchantProfile' }]
    });
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    const nextDisplayName = String(payload?.displayName || '').trim();
    if (!nextDisplayName) {
        throw new HttpError(400, 'displayName is required', 'INVALID_USER_PROFILE');
    }

    user.displayName = nextDisplayName;
    user.avatarUrl = String(payload?.avatarUrl || user.avatarUrl || '').trim();
    user.phone = String(payload?.phone || user.phone || '').trim();
    await user.save();

    if (user.role === USER_ROLES.MERCHANT_ADMIN) {
        const [profile] = user.merchantProfile
            ? [user.merchantProfile]
            : await MerchantProfile.findOrCreate({
                where: { userId: user.id },
                defaults: {
                    userId: user.id,
                    storeName: nextDisplayName,
                    companyName: '',
                    contactName: '',
                    contactPhone: user.phone || '',
                    avatarUrl: user.avatarUrl || '',
                    licenseNumber: '',
                    reviewStatus: 'approved'
                }
            });

        profile.storeName = nextDisplayName;
        profile.avatarUrl = String(user.avatarUrl || profile.avatarUrl || '').trim();
        if (!profile.contactPhone && user.phone) {
            profile.contactPhone = user.phone;
        }
        await profile.save();
    }

    return serializeUserAccount(user);
}

async function listSellerApplications() {
    const users = await User.findAll({
        where: {
            sellerApplicationStatus: ['SUBMITTED', 'APPROVED', 'REJECTED', 'PAID']
        },
        order: [['updatedAt', 'DESC']]
    });

    return users.map((user) => serializeUserAccount(user));
}

async function reviewSellerApplication(targetUserId, payload) {
    const user = await User.findByPk(targetUserId);
    if (!user) {
        throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
    }

    const decision = String(payload?.decision || '').trim().toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
        throw new HttpError(400, 'decision must be APPROVED or REJECTED', 'INVALID_REVIEW_DECISION');
    }

    const applicationPayload = parseApplicationPayload(user.sellerApplicationPayload) || {};
    user.sellerApplicationStatus = decision;
    user.sellerApplicationPayload = JSON.stringify({
        ...applicationPayload,
        review: {
            decision,
            comment: String(payload?.comment || '').trim(),
            reviewedAt: new Date().toISOString()
        }
    });

    if (decision === 'REJECTED') {
        user.sellerDepositPaid = false;
        user.sellerDepositAmount = 0;
    }

    await user.save();
    if (decision === 'APPROVED') {
        await MerchantProfile.findOrCreate({
            where: { userId: user.id },
            defaults: {
                userId: user.id,
                storeName: user.displayName,
                companyName: applicationPayload?.companyName || '',
                contactName: applicationPayload?.contactName || '',
                contactPhone: applicationPayload?.contactPhone || '',
                licenseNumber: applicationPayload?.licenseNumber || '',
                reviewStatus: 'approved'
            }
        });
    }
    return serializeUserAccount(user);
}

function normalizeDepositLedgerEntry(entry) {
    return {
        id: String(entry.id),
        type: String(entry.type || ''),
        amount: Number(entry.amount || 0),
        balanceAfter: Number(entry.balanceAfter || 0),
        note: String(entry.note || ''),
        orderId: entry.orderId ? String(entry.orderId) : '',
        createdAt: entry.createdAt
    };
}

async function listDepositLedger(userId, scope = 'all') {
    const entries = await DepositLedger.findAll({
        where: { userId },
        order: [['createdAt', 'DESC'], ['id', 'DESC']]
    });

    const normalizedScope = String(scope || 'all').toLowerCase();
    const filtered = entries.filter((entry) => {
        const type = String(entry.type || '').toLowerCase();
        if (normalizedScope === 'bid') {
            return ['topup', 'freeze', 'release', 'forfeit', 'buyer_deposit_forfeit'].includes(type);
        }
        if (normalizedScope === 'seller') {
            return ['seller_deposit', 'seller_penalty', 'seller_non_shipment_penalty'].includes(type);
        }
        return true;
    });

    return filtered.map(normalizeDepositLedgerEntry);
}

module.exports = {
    DEFAULT_BID_DEPOSIT_TARGET,
    getSellerRuleSummary,
    serializeUserAccount,
    getAccountProfile,
    topUpBidDeposit,
    submitSellerApplication,
    paySellerDeposit,
    listDepositLedger,
    updateUserProfile,
    updateMerchantProfile,
    listSellerApplications,
    reviewSellerApplication
};
