const { BidRecord, BidRequestToken, Auction, User, sequelize } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const env = require('../config/env');
const { createOrderFromAuction } = require('./orderService');
const { normalizeAuctionId } = require('./auctionService');
const {
    assertBidDepositCapacity,
    switchLeadingBidDepositHold,
    getBidDepositSnapshot,
    refreshBidDepositSnapshotByUserId
} = require('./bidDepositHoldService');

const WINDOW_MS = 200;
const BROADCAST_BUFFER_MS = 25;
const WINDOW_TTL_SECONDS = 60;

function buildRanking(ranking, bidder, bidPrice, bidAt) {
    const next = ranking.filter((entry) => entry.userId !== bidder.id);
    next.push({
        userId: bidder.id,
        username: bidder.username,
        displayName: bidder.displayName,
        bidPrice,
        bidAt
    });
    next.sort((left, right) => {
        if (right.bidPrice !== left.bidPrice) {
            return right.bidPrice - left.bidPrice;
        }
        return new Date(left.bidAt).getTime() - new Date(right.bidAt).getTime();
    });
    return next.slice(0, 10).map((entry, index) => ({
        ...entry,
        rank: index + 1
    }));
}

function getWindowId(serverTime) {
    return Math.floor(serverTime / WINDOW_MS);
}

function getWindowMinimumBid(auction, state) {
    const currentPrice = Number(state.currentPrice ?? auction.currentPrice ?? auction.startingPrice);
    if (currentPrice === Number(auction.startingPrice) && !state.highestBidderId) {
        return Number(auction.startingPrice);
    }
    return currentPrice + Number(auction.incrementAmount);
}

function buildPendingResponse({ auction, bidPrice, windowId, serverTime, depositWarning = null, recommendedBids = null }) {
    return {
        type: 'pending',
        status: 'PENDING',
        auctionId: auction.id,
        bidPrice,
        currentPrice: Number(bidPrice),
        endTime: auction.endTime,
        remainingSeconds: Math.max(0, Math.ceil((new Date(auction.endTime).getTime() - serverTime) / 1000)),
        wasExtended: false,
        extensionSeconds: Number(auction.extensionSeconds || 0),
        serverTime,
        windowId,
        recommendedBid: Math.min(
            Number(auction.ceilingPrice),
            bidPrice + Number(auction.incrementAmount || 0)
        ),
        recommendedBids: Array.isArray(recommendedBids) ? recommendedBids : [],
        depositWarning
    };
}

function buildBidBusinessKey({ auctionId, userId, idempotencyKey }) {
    return `bid:${auctionId}:${userId}:${idempotencyKey}`;
}

function buildDepositPreview(snapshot, auctionId, bidPrice) {
    if (!snapshot) {
        return null;
    }
    const requiredDeposit = Math.max(0, Number((Number(bidPrice || 0) * 0.07).toFixed(2)));
    const availableForThisBid = Number(snapshot.bidDepositBalance || 0);
    return {
        auctionId: Number(auctionId),
        requiredDeposit,
        availableForThisBid,
        hasSufficientBalance: availableForThisBid >= requiredDeposit
    };
}

function buildMirrorDepositDecision(snapshot, auctionId, bidPrice) {
    if (!snapshot) {
        return null;
    }
    const requiredDeposit = Math.max(0, Number((Number(bidPrice || 0) * 0.07).toFixed(2)));
    const availableForThisBid = Number(snapshot.bidDepositBalance || 0);
    return {
        auctionId: Number(auctionId),
        requiredDeposit,
        availableForThisBid,
        hasSufficientBalance: availableForThisBid >= requiredDeposit
    };
}

function safeParseJson(value, fallback = null) {
    if (!value) {
        return fallback;
    }
    try {
        return JSON.parse(value);
    } catch (_error) {
        return fallback;
    }
}

function classifyWindowBids(bids, minimumBid, ceilingPrice) {
    const invalidBids = [];
    const validBids = [];

    bids.forEach((entry) => {
        const numericBid = Number(entry.bidPrice);
        if (numericBid < minimumBid || numericBid > ceilingPrice) {
            invalidBids.push({
                ...entry,
                resultType: 'invalid_bid'
            });
            return;
        }

        validBids.push(entry);
    });

    validBids.sort((left, right) => {
        if (Number(right.bidPrice) !== Number(left.bidPrice)) {
            return Number(right.bidPrice) - Number(left.bidPrice);
        }
        return Number(left.serverTime) - Number(right.serverTime);
    });

    const winner = validBids[0] || null;
    const outbidBids = winner
        ? validBids.slice(1).map((entry) => ({
            ...entry,
            resultType: 'outbid_in_window'
        }))
        : [];

    return {
        winner,
        invalidBids,
        outbidBids
    };
}

function recordStage(metrics, group, stage, durationMs) {
    const totalKey = group === 'bid' ? 'bidStageTotals' : 'settleStageTotals';
    const maxKey = group === 'bid' ? 'bidStageMax' : 'settleStageMax';
    metrics[totalKey][stage] = Number(metrics[totalKey][stage] || 0) + Number(durationMs || 0);
    metrics[maxKey][stage] = Math.max(Number(metrics[maxKey][stage] || 0), Number(durationMs || 0));
}

async function measureStage(metrics, group, stage, task) {
    const startedAt = Date.now();
    try {
        return await task();
    } finally {
        recordStage(metrics, group, stage, Date.now() - startedAt);
    }
}

class BidService {
    constructor(realtimeStore, auctionService, cacheService, syncService, cacheConsistencyService = null) {
        this.realtimeStore = realtimeStore;
        this.auctionService = auctionService;
        this.cacheService = cacheService;
        this.syncService = syncService;
        this.cacheConsistencyService = cacheConsistencyService;
        this.windowTimers = new Map();
        this.broadcastTimers = new Map();
        this.isShuttingDown = false;
    }

    async placeBid({ auctionId, bidPrice, idempotencyKey, user }) {
        const startedAt = Date.now();
        const metrics = this.cacheService.metrics;
        const normalizedAuctionId = normalizeAuctionId(auctionId);
        const idempotencyMarkerKey = `bid:short:${normalizedAuctionId}:${user.id}:${idempotencyKey}`;
        metrics.bidRequests += 1;
        metrics.bidInFlight += 1;

        if (!idempotencyKey) {
            this.cacheService.metrics.bidRejected += 1;
            this.cacheService.incrementFailureCode('IDEMPOTENCY_REQUIRED');
            this.cacheService.metrics.bidInFlight = Math.max(0, this.cacheService.metrics.bidInFlight - 1);
            throw new HttpError(400, '缺少出价请求标识，请重试', 'IDEMPOTENCY_REQUIRED');
        }

        try {
            const acceptedShortKey = await measureStage(metrics, 'bid', 'short_idempotency_ms', async () => this.cacheService.setIfAbsent(
                idempotencyMarkerKey,
                '1',
                15_000
            ));
            if (!acceptedShortKey) {
                this.cacheService.metrics.bidRepeated += 1;
                throw new HttpError(409, '当前出价请求正在处理中，请勿重复提交', 'BID_REQUEST_PROCESSING');
            }

            const businessKey = buildBidBusinessKey({
                auctionId: normalizedAuctionId,
                userId: user.id,
                idempotencyKey
            });

            const existingToken = await measureStage(metrics, 'bid', 'idempotency_lookup_ms', async () => BidRequestToken.findOne({
                where: { businessKey }
            }));

            if (existingToken) {
                if (existingToken.status === 'PROCESSING') {
                    this.cacheService.metrics.bidRepeated += 1;
                    throw new HttpError(409, '当前出价正在处理中，请勿重复提交', 'BID_REQUEST_PROCESSING');
                }
                if (existingToken.status === 'SUCCESS') {
                    this.cacheService.metrics.bidRepeated += 1;
                    return safeParseJson(existingToken.responsePayload, {
                        type: 'accepted',
                        repeated: true
                    });
                }
                throw new HttpError(409, existingToken.errorMessage || '上一笔出价已失败，请重新出价', 'BID_REQUEST_FAILED');
            }

            const bidToken = await measureStage(metrics, 'bid', 'idempotency_create_ms', async () => BidRequestToken.create({
                businessKey,
                auctionId: normalizedAuctionId,
                userId: user.id,
                idempotencyKey,
                status: 'PROCESSING',
                requestPayload: JSON.stringify({
                    auctionId: normalizedAuctionId,
                    userId: user.id,
                    bidPrice,
                    idempotencyKey
                })
            }));

            const auction = await measureStage(metrics, 'bid', 'load_auction_ms', async () => this.auctionService.getAuctionBidReadModel(normalizedAuctionId));
            if (!auction) {
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: '拍卖不存在',
                    processedAt: new Date()
                });
                throw new HttpError(404, '拍卖不存在', 'AUCTION_NOT_FOUND');
            }

            const bidder = await measureStage(metrics, 'bid', 'load_user_ms', async () => this.auctionService.getUserBidReadModel(user.id));
            if (!bidder) {
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: '用户不存在',
                    processedAt: new Date()
                });
                throw new HttpError(401, '用户不存在', 'USER_NOT_FOUND');
            }

            const depositSnapshot = await measureStage(metrics, 'bid', 'deposit_snapshot_ms', async () => getBidDepositSnapshot(
                this.cacheService,
                user.id
            ));
            if (bidder && bidder.accountStatus && bidder.accountStatus !== 'ACTIVE') {
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: 'account is not active',
                    processedAt: new Date()
                });
                throw new HttpError(403, 'account is not active', 'ACCOUNT_NOT_ACTIVE');
            }

            const depositPreview = buildMirrorDepositDecision(depositSnapshot, auction.id, bidPrice);
            if (env.bidDepositMirrorPreRejectEnabled && depositPreview && !depositPreview.hasSufficientBalance) {
                const error = new HttpError(403, 'current bid deposit is insufficient for this bid', 'BID_DEPOSIT_AVAILABLE_INSUFFICIENT');
                error.details = {
                    requiredDeposit: depositPreview.requiredDeposit,
                    currentDepositBalance: Number(depositSnapshot.bidDepositBalance || 0),
                    currentFrozenAmount: Number(depositSnapshot.bidDepositFrozenAmount || 0),
                    availableForThisBid: depositPreview.availableForThisBid,
                    source: 'redis_mirror_pre_reject'
                };
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: error.message,
                    processedAt: new Date()
                });
                throw error;
            }

            const depositCapacity = await measureStage(metrics, 'bid', 'deposit_check_ms', async () => assertBidDepositCapacity({
                auctionId: auction.id,
                userId: user.id,
                targetBidPrice: bidPrice
            }));
            const acceptedByMirror = Boolean(
                env.bidDepositMirrorPreAllowEnabled
                && depositPreview
                && depositPreview.hasSufficientBalance
            );

            if (false) {
                const error = new HttpError(403, '参拍前需要先充值并冻结保证金', 'BID_DEPOSIT_REQUIRED');
                error.details = {
                    requiredDeposit: Math.max(holdAmount, DEFAULT_BID_DEPOSIT_TARGET),
                    currentDepositBalance: Number(bidder.bidDepositBalance || 0),
                    currentFrozenAmount: Number(bidder.bidDepositFrozenAmount || 0)
                };
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: error.message,
                    processedAt: new Date()
                });
                throw error;
            }

            if (await measureStage(metrics, 'bid', 'read_realtime_idempotency_ms', async () => this.realtimeStore.isIdempotent(normalizedAuctionId, idempotencyKey))) {
                const state = await measureStage(metrics, 'bid', 'read_state_ms', async () => this.realtimeStore.getAuctionState(auction));
                this.cacheService.metrics.bidRepeated += 1;
                return {
                    type: 'accepted',
                    repeated: true,
                    auctionId: auction.id,
                    currentPrice: state.currentPrice,
                    highestBidderId: state.highestBidderId,
                    recommendedBid: Math.min(
                        Number(auction.ceilingPrice),
                        Number(state.currentPrice ?? auction.currentPrice ?? auction.startingPrice) + Number(auction.incrementAmount)
                    )
                };
            }

            if (![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: '当前拍品未处于竞拍中',
                    processedAt: new Date()
                });
                throw new HttpError(400, '当前拍品未处于竞拍中', 'AUCTION_NOT_ACTIVE');
            }

            const serverTime = Date.now();
            const endTime = new Date(auction.endTime).getTime();
            if (serverTime >= endTime) {
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: '当前拍品已结束',
                    processedAt: new Date()
                });
                throw new HttpError(400, '当前拍品已结束', 'AUCTION_ENDED');
            }

            if (Number(auction.ceilingPrice) <= 0) {
                const error = new HttpError(400, '当前拍品未正确设置买断价，暂时无法出价', 'AUCTION_CEILING_NOT_CONFIGURED');
                error.details = {
                    currentPrice: auction.currentPrice,
                    nextMinimumBid: getWindowMinimumBid(auction, await measureStage(metrics, 'bid', 'read_state_ms', async () => this.realtimeStore.getAuctionState(auction))),
                    ceilingPrice: auction.ceilingPrice,
                    serverTime
                };
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: error.message,
                    processedAt: new Date()
                });
                throw error;
            }

            if (bidPrice > Number(auction.ceilingPrice)) {
                const state = await measureStage(metrics, 'bid', 'read_state_ms', async () => this.realtimeStore.getAuctionState(auction));
                const minimumBid = getWindowMinimumBid(auction, state);
                const error = new HttpError(400, `出价不能高于买断价 ¥ ${Number(auction.ceilingPrice).toFixed(2)}`, 'BID_OVER_CEILING');
                error.details = {
                    currentPrice: state.currentPrice ?? auction.currentPrice,
                    nextMinimumBid: minimumBid,
                    ceilingPrice: auction.ceilingPrice,
                    serverTime
                };
                await bidToken.update({
                    status: 'FAILED',
                    errorMessage: error.message,
                    processedAt: new Date()
                });
                throw error;
            }

            const windowId = getWindowId(serverTime);
            await measureStage(metrics, 'bid', 'enqueue_window_ms', async () => this.realtimeStore.enqueueWindowBid(normalizedAuctionId, windowId, {
                auctionId: normalizedAuctionId,
                userId: bidder.id,
                username: bidder.username,
                displayName: bidder.displayName,
                bidPrice,
                idempotencyKey,
                serverTime,
                receivedAt: new Date(serverTime).toISOString()
            }, WINDOW_TTL_SECONDS));

            await measureStage(metrics, 'bid', 'mark_idempotent_ms', async () => this.realtimeStore.markIdempotent(normalizedAuctionId, idempotencyKey));
            this.scheduleWindowSettlement(normalizedAuctionId, windowId);

            const spent = Date.now() - startedAt;
            this.cacheService.metrics.bidProcessingMsTotal += spent;
            this.cacheService.metrics.bidProcessingMsMax = Math.max(this.cacheService.metrics.bidProcessingMsMax, spent);
            this.cacheService.metrics.lastBidFinishedAt = new Date().toISOString();

            const pendingResponse = buildPendingResponse({
                auction,
                bidPrice,
                windowId,
                serverTime,
                depositWarning: depositCapacity.warning,
                depositPreview: buildDepositPreview(depositSnapshot, auction.id, bidPrice),
                depositMirrorAccepted: acceptedByMirror,
                recommendedBids: await measureStage(metrics, 'bid', 'read_recommended_bids_ms', async () => this.realtimeStore.getRecommendedBids({
                    ...(auction.toJSON ? auction.toJSON() : auction),
                    currentPrice: bidPrice
                }))
            });

            await measureStage(metrics, 'bid', 'write_pending_token_ms', async () => bidToken.update({
                responsePayload: JSON.stringify(pendingResponse),
                errorMessage: null
            }));

            return pendingResponse;
        } catch (error) {
            metrics.bidRejected += 1;
            this.cacheService.incrementFailureCode(error.code || error.message || 'UNKNOWN_ERROR');
            throw error;
        } finally {
            recordStage(metrics, 'bid', 'total_place_bid_ms', Date.now() - startedAt);
            metrics.bidInFlight = Math.max(0, metrics.bidInFlight - 1);
        }
    }

    scheduleWindowSettlement(auctionId, windowId) {
        if (this.isShuttingDown) {
            return;
        }

        const key = `${auctionId}:${windowId}`;
        if (this.windowTimers.has(key)) {
            return;
        }

        const executeAt = ((windowId + 1) * WINDOW_MS) + 5;
        const delayMs = Math.max(0, executeAt - Date.now());
        const timer = setTimeout(() => {
            this.windowTimers.delete(key);
            this.processWindow(auctionId, windowId).catch((error) => {
                this.cacheService.incrementFailureCode(error.code || error.message || 'WINDOW_SETTLEMENT_FAILED');
            });
        }, delayMs);

        this.windowTimers.set(key, timer);
    }

    async processWindow(auctionId, windowId) {
        if (this.isShuttingDown) {
            return;
        }

        const metrics = this.cacheService.metrics;
        const startedAt = Date.now();
        await this.realtimeStore.withAuctionLock(auctionId, async () => {
            if (this.isShuttingDown) {
                return;
            }

            const auction = await measureStage(metrics, 'settle', 'load_auction_ms', async () => Auction.findByPk(auctionId));
            if (!auction) {
                await this.realtimeStore.clearWindowBids(auctionId, windowId);
                return;
            }

            if (![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
                await this.realtimeStore.clearWindowBids(auctionId, windowId);
                return;
            }

            const bids = await measureStage(metrics, 'settle', 'read_window_bids_ms', async () => this.realtimeStore.readWindowBids(auctionId, windowId));
            await measureStage(metrics, 'settle', 'clear_window_bids_ms', async () => this.realtimeStore.clearWindowBids(auctionId, windowId));

            if (!bids.length) {
                return;
            }

            const state = await measureStage(metrics, 'settle', 'read_state_ms', async () => this.realtimeStore.getAuctionState(auction));
            const minimumBid = getWindowMinimumBid(auction, state);
            const { winner, invalidBids, outbidBids } = classifyWindowBids(
                bids,
                minimumBid,
                Number(auction.ceilingPrice)
            );

            if (!winner) {
                this.queueBufferedBroadcast(auctionId, async () => {
                    const latestAuction = await this.auctionService.getAuction(auctionId);
                    this.auctionService.realtime?.broadcastWindowResults(auctionId, {
                        accepted: null,
                        invalidBids,
                        outbidBids
                    });
                    this.auctionService.realtime?.broadcastAuctionUpdate(latestAuction);
                });
                return;
            }
            let latestAuction;
            let bidder;
            let previousLeaderId;
            let ranking;
            let wasExtended = false;

            await measureStage(metrics, 'settle', 'db_transaction_ms', async () => sequelize.transaction(async (transaction) => {
                latestAuction = await Auction.findByPk(auctionId, {
                    transaction,
                    lock: transaction.LOCK.UPDATE
                });

                if (!latestAuction || ![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(latestAuction.status)) {
                    return;
                }

                bidder = await User.findByPk(winner.userId, { transaction });
                if (!bidder) {
                    return;
                }

                previousLeaderId = state.highestBidderId;
                ranking = buildRanking(
                    (state.ranking || []).map((entry) => ({
                        ...entry,
                        bidAt: entry.bidAt || winner.receivedAt
                    })),
                    bidder,
                    Number(winner.bidPrice),
                    winner.receivedAt
                );

                latestAuction.currentPrice = Number(winner.bidPrice);
                latestAuction.highestBidderId = bidder.id;

                const remainingSeconds = Math.ceil((new Date(latestAuction.endTime).getTime() - winner.serverTime) / 1000);
                if (remainingSeconds <= latestAuction.extensionTriggerSeconds && Number(winner.bidPrice) < Number(latestAuction.ceilingPrice)) {
                    latestAuction.endTime = new Date(new Date(latestAuction.endTime).getTime() + (latestAuction.extensionSeconds * 1000));
                    latestAuction.status = AUCTION_STATUS.EXTENDED;
                    wasExtended = true;
                }

                if (Number(winner.bidPrice) === Number(latestAuction.ceilingPrice)) {
                    latestAuction.status = AUCTION_STATUS.SOLD;
                    latestAuction.resultMessage = '达到封顶价，已成交';
                }

                await latestAuction.save({ transaction });
                await BidRecord.create({
                    auctionId: latestAuction.id,
                    userId: bidder.id,
                    bidPrice: Number(winner.bidPrice),
                    idempotencyKey: winner.idempotencyKey
                }, { transaction });
                await switchLeadingBidDepositHold({
                    auctionId: latestAuction.id,
                    previousUserId: previousLeaderId,
                    nextUserId: bidder.id,
                    nextBidPrice: Number(winner.bidPrice),
                    transaction
                });
            }));

            if (!latestAuction || !bidder || !ranking) {
                return;
            }

            const depositSnapshotRefreshUserIds = [
                previousLeaderId,
                bidder?.id
            ].filter((value, index, values) => value && values.indexOf(value) === index);
            for (const refreshUserId of depositSnapshotRefreshUserIds) {
                // Redis mirror follows the committed Postgres truth after each settlement.
                // eslint-disable-next-line no-await-in-loop
                await measureStage(metrics, 'settle', 'refresh_deposit_snapshot_ms', async () => refreshBidDepositSnapshotByUserId(refreshUserId, this.cacheService));
            }

            const nextState = {
                currentPrice: Number(winner.bidPrice),
                highestBidderId: bidder.id,
                ranking,
                lastBidAt: winner.receivedAt
            };

            await measureStage(metrics, 'settle', 'save_state_ms', async () => this.realtimeStore.saveAuctionState(latestAuction.id, nextState));
            const recommendedBids = await measureStage(metrics, 'settle', 'save_recommended_bids_ms', async () => this.realtimeStore.saveRecommendedBids({
                ...(latestAuction.toJSON ? latestAuction.toJSON() : latestAuction),
                currentPrice: nextState.currentPrice
            }, null));
            await measureStage(metrics, 'settle', 'invalidate_cache_ms', async () => this.cacheConsistencyService?.invalidateAuction(latestAuction.id, latestAuction.liveRoomId));
            this.cacheService.metrics.bidSuccess += 1;

            if (invalidBids.length) {
                await BidRequestToken.update({
                    status: 'FAILED',
                    errorMessage: '当前出价未满足本轮有效出价条件',
                    processedAt: new Date()
                }, {
                    where: {
                        auctionId: latestAuction.id,
                        idempotencyKey: invalidBids.map((entry) => entry.idempotencyKey)
                    }
                });
            }

            if (outbidBids.length) {
                await BidRequestToken.update({
                    status: 'FAILED',
                    errorMessage: '本轮出价已被更高出价超过',
                    processedAt: new Date()
                }, {
                    where: {
                        auctionId: latestAuction.id,
                        idempotencyKey: outbidBids.map((entry) => entry.idempotencyKey)
                    }
                });
            }

            await measureStage(metrics, 'settle', 'write_success_token_ms', async () => BidRequestToken.update({
                status: 'SUCCESS',
                responsePayload: JSON.stringify({
                    type: 'accepted',
                    status: 'SUCCESS',
                    auctionId: latestAuction.id,
                    bidPrice: Number(winner.bidPrice),
                    currentPrice: Number(latestAuction.currentPrice),
                    highestBidderId: bidder.id,
                    endTime: latestAuction.endTime,
                    remainingSeconds: Math.max(0, Math.ceil((new Date(latestAuction.endTime).getTime() - Date.now()) / 1000)),
                    wasExtended,
                    extensionSeconds: Number(latestAuction.extensionSeconds || 0),
                    recommendedBids,
                    auctionStatus: latestAuction.status,
                    settledAt: Date.now()
                }),
                errorMessage: null,
                processedAt: new Date()
            }, {
                where: {
                    auctionId: latestAuction.id,
                    userId: bidder.id,
                    idempotencyKey: winner.idempotencyKey
                }
            }));

            if (latestAuction.status === AUCTION_STATUS.SOLD) {
                await createOrderFromAuction(latestAuction);
                this.auctionService.clearAuctionTimers(latestAuction.id);
                if (latestAuction.autoStartNextLotEnabled) {
                    this.auctionService.scheduleNextLot(
                        latestAuction.liveRoomId,
                        Number(latestAuction.autoStartNextLotDelaySeconds || 5)
                    );
                }
            } else {
                await this.auctionService.syncSchedule(latestAuction);
            }

            this.queueBufferedBroadcast(latestAuction.id, async () => {
                if (this.isShuttingDown) {
                    return;
                }
                const hydratedAuction = await this.auctionService.getAuction(latestAuction.id);
                await this.auctionService.realtime?.broadcastBidOutcome({
                    type: 'accepted',
                    auction: latestAuction,
                    state: nextState,
                    previousLeaderId,
                    wasExtended,
                    repeated: false,
                    recommendedBid: Math.min(Number(latestAuction.ceilingPrice), Number(winner.bidPrice) + Number(latestAuction.incrementAmount)),
                    settledAt: Date.now(),
                    latestAuction: hydratedAuction,
                    invalidBids,
                    outbidBids
                });
            });
        });
        recordStage(metrics, 'settle', 'total_process_window_ms', Date.now() - startedAt);
    }

    queueBufferedBroadcast(auctionId, handler) {
        if (this.isShuttingDown) {
            return;
        }

        const key = String(auctionId);
        if (this.broadcastTimers.has(key)) {
            return;
        }

        const timer = setTimeout(async () => {
            this.broadcastTimers.delete(key);
            if (this.isShuttingDown) {
                return;
            }
            await handler();
        }, BROADCAST_BUFFER_MS);

        this.broadcastTimers.set(key, timer);
    }

    shutdown() {
        this.isShuttingDown = true;
        for (const timer of this.windowTimers.values()) {
            clearTimeout(timer);
        }
        for (const timer of this.broadcastTimers.values()) {
            clearTimeout(timer);
        }
        this.windowTimers.clear();
        this.broadcastTimers.clear();
    }
}

module.exports = { BidService, WINDOW_MS, BROADCAST_BUFFER_MS, getWindowId, getWindowMinimumBid, buildRanking, classifyWindowBids };
