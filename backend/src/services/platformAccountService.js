const { PlatformAccount, AccountLedger } = require('../models');

const PLATFORM_ACCOUNTS = {
    ESCROW: 'platform:escrow',
    PENALTY: 'platform:penalty',
    FEE: 'platform:fee'
};

async function getOrCreatePlatformAccount(accountKey, accountType, transaction = null) {
    const [account] = await PlatformAccount.findOrCreate({
        where: { accountKey },
        defaults: {
            accountKey,
            accountType,
            currency: 'CNY',
            balance: 0,
            status: 'ACTIVE'
        },
        transaction
    });

    if (transaction) {
        return PlatformAccount.findByPk(account.id, {
            transaction,
            lock: transaction.LOCK.UPDATE
        });
    }

    return account;
}

async function recordPlatformLedger({
    accountKey,
    accountType,
    orderId = null,
    userId = null,
    businessKey,
    type,
    direction,
    amount,
    note = '',
    transaction = null
}) {
    const existing = await AccountLedger.findOne({
        where: { businessKey },
        transaction
    });
    if (existing) {
        return existing;
    }

    const account = await getOrCreatePlatformAccount(accountKey, accountType, transaction);
    const numericAmount = Number(amount || 0);
    const delta = direction === 'DEBIT' ? -numericAmount : numericAmount;
    account.balance = Number((Number(account.balance || 0) + delta).toFixed(2));
    await account.save({ transaction });

    return AccountLedger.create({
        accountId: account.id,
        orderId,
        userId,
        businessKey,
        type,
        direction,
        amount: numericAmount,
        balanceAfter: Number(account.balance || 0),
        note
    }, { transaction });
}

function recordEscrowCredit(options) {
    return recordPlatformLedger({
        ...options,
        accountKey: PLATFORM_ACCOUNTS.ESCROW,
        accountType: 'ESCROW',
        direction: 'CREDIT'
    });
}

function recordEscrowDebit(options) {
    return recordPlatformLedger({
        ...options,
        accountKey: PLATFORM_ACCOUNTS.ESCROW,
        accountType: 'ESCROW',
        direction: 'DEBIT'
    });
}

function recordPenaltyCredit(options) {
    return recordPlatformLedger({
        ...options,
        accountKey: PLATFORM_ACCOUNTS.PENALTY,
        accountType: 'PENALTY',
        direction: 'CREDIT'
    });
}

module.exports = {
    PLATFORM_ACCOUNTS,
    getOrCreatePlatformAccount,
    recordPlatformLedger,
    recordEscrowCredit,
    recordEscrowDebit,
    recordPenaltyCredit
};
