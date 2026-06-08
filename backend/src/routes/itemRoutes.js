const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');
const { HttpError } = require('../utils/httpError');
const { AuctionItem, Auction } = require('../models');
const { DEFAULT_CATEGORY, normalizeCategory } = require('../utils/category');
const { performance } = require('perf_hooks');

function normalizeImageUrls(input, fallbackImageUrl = '') {
    const values = Array.isArray(input)
        ? input
        : typeof input === 'string' && input
            ? [input]
            : fallbackImageUrl
                ? [fallbackImageUrl]
                : [];

    return values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean);
}

function serializeItem(item) {
    const source = item.toJSON ? item.toJSON() : item;
    const auctions = source.auctions || [];
    const liveRoomMap = new Map();
    const imageUrls = normalizeImageUrls(source.imageUrls, source.imageUrl);

    auctions.forEach((auction) => {
        if (!liveRoomMap.has(auction.liveRoomId)) {
            liveRoomMap.set(auction.liveRoomId, {
                liveRoomId: auction.liveRoomId,
                liveRoomTitle: auction.liveRoomTitle,
                statuses: new Set(),
                lotCount: 0
            });
        }

        const room = liveRoomMap.get(auction.liveRoomId);
        room.statuses.add(auction.status);
        room.lotCount += 1;
    });

    return {
        ...source,
        category: normalizeCategory(source.category),
        imageUrl: imageUrls[0] || '',
        imageUrls,
        usageCount: auctions.length,
        liveRooms: Array.from(liveRoomMap.values()).map((room) => ({
            liveRoomId: room.liveRoomId,
            liveRoomTitle: room.liveRoomTitle,
            lotCount: room.lotCount,
            statuses: Array.from(room.statuses)
        }))
    };
}

function createItemRoutes(services = {}) {
    const router = express.Router();
    const { auctionService, liveRoomService, realtime } = services;

    router.get('/', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const where = { sellerId: req.user.id };
            if (req.query.category) {
                where.category = normalizeCategory(req.query.category);
            }

            const items = await AuctionItem.findAll({
                where,
                include: [{
                    model: Auction,
                    as: 'auctions',
                    attributes: ['id', 'liveRoomId', 'liveRoomTitle', 'status', 'lotOrder']
                }],
                order: [['createdAt', 'DESC']]
            });
            res.json(items.map(serializeItem));
        } catch (error) {
            next(error);
        }
    });

    router.post('/', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const { name, category, imageUrl, imageUrls, description } = req.body || {};
            if (!name) {
                throw new HttpError(400, 'item name is required', 'ITEM_NAME_REQUIRED');
            }

            const normalizedImageUrls = normalizeImageUrls(imageUrls, imageUrl);

            const item = await AuctionItem.create({
                sellerId: req.user.id,
                name,
                category: normalizeCategory(category || DEFAULT_CATEGORY),
                imageUrl: normalizedImageUrls[0] || '',
                imageUrls: normalizedImageUrls,
                source: req.body?.source || '',
                era: req.body?.era || '',
                specification: req.body?.specification || '',
                inventory: Number(req.body?.inventory || 1),
                reviewStatus: req.body?.reviewStatus || 'draft',
                description: description || ''
            });

            res.status(201).json(serializeItem(item));
        } catch (error) {
            next(error);
        }
    });

    router.post('/batch', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const payload = Array.isArray(req.body?.items) ? req.body.items : [];
            if (!payload.length) {
                throw new HttpError(400, 'items payload is required', 'ITEM_BATCH_REQUIRED');
            }

            const created = [];
            for (const entry of payload) {
                if (!entry?.name) {
                    throw new HttpError(400, 'each item name is required', 'ITEM_BATCH_NAME_REQUIRED');
                }

                const normalizedImageUrls = normalizeImageUrls(entry.imageUrls, entry.imageUrl);
                const item = await AuctionItem.create({
                    sellerId: req.user.id,
                    name: entry.name,
                    category: normalizeCategory(entry.category || DEFAULT_CATEGORY),
                    imageUrl: normalizedImageUrls[0] || '',
                    imageUrls: normalizedImageUrls,
                    source: entry.source || '',
                    era: entry.era || '',
                    specification: entry.specification || '',
                    inventory: Number(entry.inventory || 1),
                    reviewStatus: entry.reviewStatus || 'draft',
                    description: entry.description || ''
                });
                created.push(serializeItem(item));
            }

            res.status(201).json(created);
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:itemId', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const item = await AuctionItem.findByPk(req.params.itemId);
            if (!item) {
                throw new HttpError(404, 'item not found', 'ITEM_NOT_FOUND');
            }
            if (item.sellerId !== req.user.id) {
                throw new HttpError(403, 'you can only edit your own item', 'ITEM_EDIT_FORBIDDEN_OWNER');
            }

            item.name = req.body.name ?? item.name;
            item.category = req.body.category !== undefined
                ? normalizeCategory(req.body.category)
                : item.category;
            if (req.body.imageUrl !== undefined || req.body.imageUrls !== undefined) {
                const normalizedImageUrls = normalizeImageUrls(req.body.imageUrls, req.body.imageUrl ?? item.imageUrl);
                item.imageUrl = normalizedImageUrls[0] || '';
                item.imageUrls = normalizedImageUrls;
            }
            item.description = req.body.description ?? item.description;
            item.source = req.body.source ?? item.source;
            item.era = req.body.era ?? item.era;
            item.specification = req.body.specification ?? item.specification;
            item.inventory = req.body.inventory !== undefined ? Number(req.body.inventory) : item.inventory;
            item.reviewStatus = req.body.reviewStatus ?? item.reviewStatus;
            await item.save();

            const refreshed = await AuctionItem.findByPk(item.id, {
                include: [{
                    model: Auction,
                    as: 'auctions',
                    attributes: ['id', 'liveRoomId', 'liveRoomTitle', 'status', 'lotOrder']
                }]
            });

            res.json(serializeItem(refreshed));
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:itemId', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const item = await AuctionItem.findByPk(req.params.itemId, {
                include: [{
                    model: Auction,
                    as: 'auctions',
                    attributes: ['id']
                }]
            });

            if (!item) {
                throw new HttpError(404, 'item not found', 'ITEM_NOT_FOUND');
            }
            if (item.sellerId !== req.user.id) {
                throw new HttpError(403, 'you can only delete your own item', 'ITEM_DELETE_FORBIDDEN_OWNER');
            }
            if (Array.isArray(item.auctions) && item.auctions.length > 0) {
                throw new HttpError(409, 'item is already used in live rooms and cannot be deleted', 'ITEM_DELETE_IN_USE');
            }

            await item.destroy();
            res.status(204).send();
        } catch (error) {
            next(error);
        }
    });

    router.post('/:itemId/upload-to-live-room', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            if (!auctionService || !liveRoomService) {
                throw new HttpError(500, 'upload service is not configured', 'ITEM_UPLOAD_SERVICE_MISSING');
            }

            const totalStartedAt = performance.now();
            let checkpoint = totalStartedAt;

            const item = await AuctionItem.findByPk(req.params.itemId, {
                include: [{
                    model: Auction,
                    as: 'auctions',
                    attributes: ['id', 'liveRoomId', 'liveRoomTitle', 'status', 'lotOrder']
                }]
            });
            const itemLoadedAt = performance.now();

            if (!item) {
                throw new HttpError(404, 'item not found', 'ITEM_NOT_FOUND');
            }
            if (item.sellerId !== req.user.id) {
                throw new HttpError(403, 'you can only upload your own item', 'ITEM_UPLOAD_FORBIDDEN_OWNER');
            }

            const createdAuction = await auctionService.createAuction({
                liveRoomId: req.body?.liveRoomId,
                itemId: Number(item.id),
                title: req.body?.title || item.name,
                startingPrice: Number(req.body?.startingPrice),
                incrementAmount: Number(req.body?.incrementAmount),
                ceilingPrice: Number(req.body?.ceilingPrice || 0),
                startTime: req.body?.startTime,
                endTime: req.body?.endTime,
                extensionSeconds: Number(req.body?.extensionSeconds || 10),
                extensionTriggerSeconds: Number(req.body?.extensionTriggerSeconds || 20),
                status: req.body?.status || 'scheduled',
                lotOrder: Number(req.body?.lotOrder || 1),
                autoStartNextLotEnabled: req.body?.autoStartNextLotEnabled,
                autoStartNextLotDelaySeconds: req.body?.autoStartNextLotDelaySeconds
            }, req.user);
            const auctionCreatedAt = performance.now();

            const refreshedItem = await AuctionItem.findByPk(item.id, {
                include: [{
                    model: Auction,
                    as: 'auctions',
                    attributes: ['id', 'liveRoomId', 'liveRoomTitle', 'status', 'lotOrder']
                }]
            });
            const itemReloadedAt = performance.now();

            const liveRoom = await liveRoomService.getLiveRoom(createdAuction.liveRoomId, req.user);
            const liveRoomLoadedAt = performance.now();
            realtime?.broadcastAuctionUpdate?.(createdAuction);
            const broadcastFinishedAt = performance.now();

            const timings = {
                loadItemMs: Math.round(itemLoadedAt - checkpoint),
                createAuctionMs: Math.round(auctionCreatedAt - itemLoadedAt),
                reloadItemMs: Math.round(itemReloadedAt - auctionCreatedAt),
                loadLiveRoomMs: Math.round(liveRoomLoadedAt - itemReloadedAt),
                broadcastMs: Math.round(broadcastFinishedAt - liveRoomLoadedAt),
                totalServerMs: Math.round(broadcastFinishedAt - totalStartedAt)
            };

            res.status(201).json({
                auction: createdAuction,
                item: serializeItem(refreshedItem),
                liveRoom,
                timings
            });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createItemRoutes };
