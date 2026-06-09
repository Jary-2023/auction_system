function auctionDetailKey(auctionId) {
    return `cache:auction:${auctionId}:detail`;
}

function auctionRankingKey(auctionId) {
    return `cache:auction:${auctionId}:ranking`;
}

function auctionBidReadKey(auctionId) {
    return `cache:auction:${auctionId}:bid-read`;
}

function bidDepositSnapshotKey(userId) {
    return `cache:user:${userId}:bid-deposit`;
}

function liveRoomDetailKey(liveRoomId) {
    return `cache:live-room:${liveRoomId}:detail`;
}

function liveRoomListKey(scope = 'public') {
    return `cache:live-room:list:${scope}`;
}

function cacheInvalidationQueueKey() {
    return 'queue:cache:invalidate';
}

module.exports = {
    auctionDetailKey,
    auctionRankingKey,
    auctionBidReadKey,
    bidDepositSnapshotKey,
    liveRoomDetailKey,
    liveRoomListKey,
    cacheInvalidationQueueKey
};
