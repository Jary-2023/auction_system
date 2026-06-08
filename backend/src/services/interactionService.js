const { Auction, AuctionComment, AuctionFavorite, AuctionReminder, User } = require('../models');
const { HttpError } = require('../utils/httpError');

function formatComment(comment) {
    return {
        id: String(comment.id),
        content: comment.content,
        createdAt: comment.createdAt,
        user: comment.user
            ? {
                id: String(comment.user.id),
                name: comment.user.displayName || comment.user.username
            }
            : null
    };
}

class InteractionService {
    constructor({ cacheService, realtime }) {
        this.cacheService = cacheService;
        this.realtime = realtime;
    }

    setRealtime(realtime) {
        this.realtime = realtime;
    }

    async ensureAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId);
        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }
        return auction;
    }

    async listComments(auctionId) {
        await this.ensureAuction(auctionId);
        const comments = await AuctionComment.findAll({
            where: { auctionId },
            include: [{ model: User, as: 'user', attributes: ['id', 'username', 'displayName'] }],
            order: [['createdAt', 'DESC']],
            limit: 50
        });
        return comments
            .map(formatComment)
            .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
    }

    async addComment(auctionId, user, payload) {
        await this.ensureAuction(auctionId);
        const content = String(payload?.content || '').trim();
        if (!content) {
            throw new HttpError(400, 'comment content is required', 'COMMENT_CONTENT_REQUIRED');
        }

        const comment = await AuctionComment.create({
            auctionId: Number(auctionId),
            userId: user.id,
            content
        });

        const hydrated = await AuctionComment.findByPk(comment.id, {
            include: [{ model: User, as: 'user', attributes: ['id', 'username', 'displayName'] }]
        });
        const formatted = formatComment(hydrated);
        await this.realtime?.broadcastCommentAdded?.(auctionId, formatted);
        return formatted;
    }

    async likeAuction(auctionId) {
        const auction = await this.ensureAuction(auctionId);
        const auctionLikesKey = `auction:metrics:${auctionId}:likes`;
        const roomLikesKey = `live-room:${auction.liveRoomId}:likes`;
        const [currentAuctionLikes, currentRoomLikes] = await Promise.all([
            this.cacheService.getJson(auctionLikesKey, 0),
            this.cacheService.getJson(roomLikesKey, 0)
        ]);
        const nextAuctionLikes = Number(currentAuctionLikes || 0) + 1;
        const nextRoomLikes = Number(currentRoomLikes || 0) + 1;

        await Promise.all([
            this.cacheService.setJson(auctionLikesKey, nextAuctionLikes),
            this.cacheService.setJson(roomLikesKey, nextRoomLikes)
        ]);

        const payload = {
            auctionId: String(auctionId),
            likes: nextAuctionLikes,
            liveRoomLikes: nextRoomLikes
        };
        await this.realtime?.broadcastLikeChanged?.(auctionId, payload);
        return payload;
    }

    async setFavorite(auctionId, user, enabled) {
        await this.ensureAuction(auctionId);
        if (enabled) {
            await AuctionFavorite.findOrCreate({
                where: {
                    auctionId: Number(auctionId),
                    userId: user.id
                },
                defaults: {
                    auctionId: Number(auctionId),
                    userId: user.id
                }
            });
        } else {
            await AuctionFavorite.destroy({
                where: {
                    auctionId: Number(auctionId),
                    userId: user.id
                }
            });
        }

        const favoriteCount = await AuctionFavorite.count({ where: { auctionId: Number(auctionId) } });
        return {
            auctionId: String(auctionId),
            isFavorite: Boolean(enabled),
            favoriteCount
        };
    }

    async setReminder(auctionId, user, enabled = true) {
        await this.ensureAuction(auctionId);
        const [record] = await AuctionReminder.findOrCreate({
            where: {
                auctionId: Number(auctionId),
                userId: user.id
            },
            defaults: {
                auctionId: Number(auctionId),
                userId: user.id,
                enabled: Boolean(enabled)
            }
        });

        if (record.enabled !== Boolean(enabled)) {
            record.enabled = Boolean(enabled);
            await record.save();
        }

        return {
            auctionId: String(auctionId),
            enabled: Boolean(record.enabled)
        };
    }

    async getInteractionState(auctionId, user) {
        await this.ensureAuction(auctionId);
        const [isFavorite, reminder, favoriteCount] = await Promise.all([
            user
                ? AuctionFavorite.findOne({ where: { auctionId: Number(auctionId), userId: user.id } })
                : null,
            user
                ? AuctionReminder.findOne({ where: { auctionId: Number(auctionId), userId: user.id } })
                : null,
            AuctionFavorite.count({ where: { auctionId: Number(auctionId) } })
        ]);

        return {
            auctionId: String(auctionId),
            isFavorite: Boolean(isFavorite),
            reminderEnabled: Boolean(reminder?.enabled),
            favoriteCount
        };
    }
}

module.exports = { InteractionService };
