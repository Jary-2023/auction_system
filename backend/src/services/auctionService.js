const { Auction, AuctionItem, BidRecord, Order, User } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { createOrderFromAuction } = require('./orderService');

function serializeAuction(auction, extra = {}) {
    const source = auction.toJSON ? auction.toJSON() : auction;
    return {
        ...source,
        ...extra
    };
}

class AuctionService {
    constructor(realtimeStore) {
        this.realtimeStore = realtimeStore;
        this.endTimers = new Map();
    }

    async listAuctions() {
        const auctions = await Auction.findAll({
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] }
            ],
            order: [['createdAt', 'DESC']]
        });

        return Promise.all(auctions.map(async (auction) => {
            const state = await this.realtimeStore.getAuctionState(auction);
            return serializeAuction(auction, {
                currentPrice: state.currentPrice,
                highestBidderId: state.highestBidderId,
                ranking: state.ranking || []
            });
        }));
    }

    async getAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId, {
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'highestBidder', attributes: ['id', 'username', 'displayName'] },
                { model: BidRecord, as: 'bids', include: [{ model: User, as: 'user', attributes: ['id', 'username', 'displayName'] }], limit: 20, order: [['createdAt', 'DESC']] }
            ]
        });

        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }

        const state = await this.realtimeStore.getAuctionState(auction);
        return serializeAuction(auction, {
            currentPrice: state.currentPrice,
            highestBidderId: state.highestBidderId,
            ranking: state.ranking || []
        });
    }

    async getRanking(auctionId) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        const state = await this.realtimeStore.getAuctionState(auction);
        return state.ranking || [];
    }

    async createAuction(payload) {
        const item = await AuctionItem.create({
            name: payload.item.name,
            imageUrl: payload.item.imageUrl || '',
            description: payload.item.description || ''
        });

        const auction = await Auction.create({
            itemId: item.id,
            title: payload.title || item.name,
            startingPrice: payload.startingPrice,
            incrementAmount: payload.incrementAmount,
            ceilingPrice: payload.ceilingPrice,
            startTime: payload.startTime,
            endTime: payload.endTime,
            extensionSeconds: payload.extensionSeconds || 10,
            extensionTriggerSeconds: payload.extensionTriggerSeconds || 20,
            status: payload.status || AUCTION_STATUS.DRAFT,
            currentPrice: payload.startingPrice
        });

        await this.realtimeStore.saveAuctionState(auction.id, {
            currentPrice: auction.currentPrice,
            highestBidderId: null,
            ranking: []
        });

        await this.syncSchedule(auction);
        return this.getAuction(auction.id);
    }

    async updateAuction(auctionId, payload) {
        const auction = await Auction.findByPk(auctionId, { include: [{ model: AuctionItem, as: 'item' }] });
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        if (![AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED].includes(auction.status)) {
            throw new HttpError(400, 'only draft or scheduled auctions can be edited', 'AUCTION_EDIT_FORBIDDEN');
        }

        if (payload.item) {
            await auction.item.update({
                name: payload.item.name ?? auction.item.name,
                imageUrl: payload.item.imageUrl ?? auction.item.imageUrl,
                description: payload.item.description ?? auction.item.description
            });
        }

        const editableFields = ['title', 'startingPrice', 'incrementAmount', 'ceilingPrice', 'startTime', 'endTime', 'extensionSeconds', 'extensionTriggerSeconds', 'status'];
        editableFields.forEach((field) => {
            if (payload[field] !== undefined) {
                auction[field] = payload[field];
            }
        });
        if (payload.startingPrice !== undefined) {
            auction.currentPrice = payload.startingPrice;
        }

        await auction.save();
        await this.realtimeStore.saveAuctionState(auction.id, {
            currentPrice: auction.currentPrice,
            highestBidderId: auction.highestBidderId,
            ranking: []
        });
        await this.syncSchedule(auction);
        return this.getAuction(auction.id);
    }

    async startAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        if (![AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED].includes(auction.status)) {
            throw new HttpError(400, 'auction cannot be started', 'AUCTION_START_FORBIDDEN');
        }
        auction.status = AUCTION_STATUS.ACTIVE;
        await auction.save();
        await this.syncSchedule(auction);
        return this.getAuction(auction.id);
    }

    async cancelAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        if ([AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status)) {
            throw new HttpError(400, 'auction cannot be cancelled', 'AUCTION_CANCEL_FORBIDDEN');
        }
        auction.status = AUCTION_STATUS.CANCELLED;
        auction.resultMessage = '竞拍已取消';
        await auction.save();
        this.clearTimer(auction.id);
        return this.getAuction(auction.id);
    }

    async finishAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction || [AUCTION_STATUS.SOLD, AUCTION_STATUS.CANCELLED, AUCTION_STATUS.FAILED].includes(auction.status)) {
            return auction;
        }
        if (auction.highestBidderId) {
            auction.status = AUCTION_STATUS.SOLD;
            auction.resultMessage = '竞拍成交';
            await auction.save();
            await createOrderFromAuction(auction);
        } else {
            auction.status = AUCTION_STATUS.FAILED;
            auction.resultMessage = '无人出价，竞拍流拍';
            await auction.save();
        }
        this.clearTimer(auction.id);
        return auction;
    }

    async syncSchedule(auction) {
        this.clearTimer(auction.id);
        const endTime = new Date(auction.endTime).getTime();
        const now = Date.now();
        if (endTime <= now) {
            await this.finishAuction(auction.id);
            return;
        }
        if (![AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)) {
            return;
        }
        const timer = setTimeout(() => {
            this.finishAuction(auction.id).catch((error) => {
                console.error('Failed to finish auction:', error);
            });
        }, endTime - now);
        this.endTimers.set(String(auction.id), timer);
    }

    clearTimer(auctionId) {
        const key = String(auctionId);
        if (this.endTimers.has(key)) {
            clearTimeout(this.endTimers.get(key));
            this.endTimers.delete(key);
        }
    }

    async bootstrapSchedules() {
        const auctions = await Auction.findAll();
        for (const auction of auctions) {
            await this.syncSchedule(auction);
        }
    }

    async listOrders() {
        return Order.findAll({
            include: [
                { model: Auction, as: 'auction' },
                { model: User, as: 'buyer', attributes: ['id', 'username', 'displayName'] },
                { model: AuctionItem, as: 'item' }
            ],
            order: [['createdAt', 'DESC']]
        });
    }
}

module.exports = {
    AuctionService,
    serializeAuction
};
