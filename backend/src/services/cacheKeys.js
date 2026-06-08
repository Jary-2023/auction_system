function auctionDetailKey(auctionId) {
    return `cache:auction:${auctionId}:detail`;
}

function auctionRankingKey(auctionId) {
    return `cache:auction:${auctionId}:ranking`;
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
    liveRoomDetailKey,
    liveRoomListKey,
    cacheInvalidationQueueKey
};
