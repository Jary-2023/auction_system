const { AUCTION_STATUS } = require('../constants');

const AUCTION_STATUS_ALIASES = Object.values(AUCTION_STATUS).reduce((acc, status) => {
    acc[status] = status;
    acc[String(status).toLowerCase()] = status;
    return acc;
}, {});

function normalizeAuctionStatus(status, fallback = AUCTION_STATUS.DRAFT) {
    if (status === undefined || status === null || status === '') {
        return fallback;
    }
    return AUCTION_STATUS_ALIASES[String(status)] || AUCTION_STATUS_ALIASES[String(status).toUpperCase()] || fallback;
}

module.exports = {
    normalizeAuctionStatus,
};
