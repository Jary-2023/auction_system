const AUCTION_STATUS = {
    DRAFT: 'DRAFT',
    SCHEDULED: 'SCHEDULED',
    ACTIVE: 'ACTIVE',
    EXTENDED: 'EXTENDED',
    SOLD: 'SOLD',
    CANCELLED: 'CANCELLED',
    FAILED: 'FAILED'
};

const USER_ROLES = {
    ADMIN: 'admin',
    USER: 'user'
};

const PAYMENT_STATUS = {
    PENDING: 'PENDING',
    PAID: 'PAID'
};

module.exports = {
    AUCTION_STATUS,
    USER_ROLES,
    PAYMENT_STATUS
};
