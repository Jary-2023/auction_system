const { Auction, AuctionFavorite, AuctionItem, BidRecord, User, UserAddress } = require('../models');
const { USER_ACCOUNT_STATUS, USER_ROLES } = require('../constants');
const { HttpError } = require('../utils/httpError');
const { getMerchantScopedUserMeta, parseUserMetadata, updateUserMetadata } = require('../utils/userMetadata');

function formatMoney(value) {
    return Number(value || 0).toFixed(2);
}

function formatUserLevel(user, metadata) {
    if (metadata.isVip) {
        return 'VIP';
    }
    if (user.bidDepositBalance >= 5000) {
        return 'PREMIUM';
    }
    return 'STANDARD';
}

class DesktopUserInsightsService {
    async getUserDetail(userId, merchantUser) {
        const user = await User.findOne({
            where: { id: userId, role: USER_ROLES.USER },
            include: [{ model: UserAddress, as: 'addresses' }]
        });

        if (!user) {
            throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
        }

        const metadata = parseUserMetadata(user);
        const merchantMeta = getMerchantScopedUserMeta(metadata, merchantUser.id);

        const [recentBids, favorites] = await Promise.all([
            BidRecord.findAll({
                where: { userId: user.id },
                include: [{ model: Auction, as: 'auction', attributes: ['id', 'title', 'currentPrice'] }],
                order: [['createdAt', 'DESC']],
                limit: 5
            }),
            AuctionFavorite.findAll({
                where: { userId: user.id },
                include: [{
                    model: Auction,
                    as: 'auction',
                    include: [{ model: AuctionItem, as: 'item', attributes: ['name', 'imageUrl', 'imageUrls'] }]
                }],
                order: [['createdAt', 'DESC']],
                limit: 8
            })
        ]);

        const totalBidAmount = recentBids.reduce((sum, item) => sum + Number(item.bidPrice || 0), 0);

        return {
            id: String(user.id),
            nickname: user.displayName || user.username,
            username: user.username,
            avatar: user.avatarUrl || '',
            phone: user.phone || '',
            email: merchantMeta.email || `${user.username}@example.com`,
            createdAt: user.createdAt,
            sourceChannel: merchantMeta.sourceChannel || '自然注册',
            accountStatus: user.accountStatus,
            verificationStatus: merchantMeta.verificationStatus || 'VERIFIED',
            level: formatUserLevel(user, merchantMeta),
            totalSpend: merchantMeta.totalSpend || formatMoney(totalBidAmount),
            bidCount: recentBids.length,
            lastActiveAt: recentBids[0]?.createdAt || user.updatedAt,
            tags: Array.isArray(merchantMeta.tags) && merchantMeta.tags.length ? merchantMeta.tags : ['活跃用户', '收藏用户'],
            note: merchantMeta.note || '',
            addresses: (user.addresses || []).map((address) => ({
                id: String(address.id),
                receiverName: address.receiverName,
                receiverPhone: address.receiverPhone,
                province: address.province,
                city: address.city,
                district: address.district,
                detailAddress: address.detailAddress,
                isDefault: Boolean(address.isDefault)
            })),
            recentBids: recentBids.map((bid) => ({
                id: String(bid.id),
                auctionId: String(bid.auctionId),
                auctionTitle: bid.auction?.title || '',
                bidPrice: formatMoney(bid.bidPrice),
                createdAt: bid.createdAt
            })),
            favorites: favorites.map((favorite) => ({
                id: String(favorite.id),
                auctionId: String(favorite.auctionId),
                title: favorite.auction?.title || favorite.auction?.item?.name || '',
                image: favorite.auction?.item?.imageUrl || favorite.auction?.item?.imageUrls?.[0] || ''
            }))
        };
    }

    async updateUserTags(userId, tags, merchantUser) {
        const user = await User.findOne({ where: { id: userId, role: USER_ROLES.USER } });
        if (!user) {
            throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
        }

        const normalizedTags = Array.isArray(tags)
            ? tags.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 12)
            : [];

        await updateUserMetadata(user, (metadata) => {
            const merchantUserOps = { ...(metadata.merchantUserOps || {}) };
            const merchantKey = String(merchantUser.id);
            merchantUserOps[merchantKey] = {
                ...(merchantUserOps[merchantKey] || {}),
                tags: normalizedTags
            };
            return { ...metadata, merchantUserOps };
        });

        return this.getUserDetail(userId, merchantUser);
    }

    async updateUserNote(userId, note, merchantUser) {
        const user = await User.findOne({ where: { id: userId, role: USER_ROLES.USER } });
        if (!user) {
            throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
        }

        await updateUserMetadata(user, (metadata) => {
            const merchantUserOps = { ...(metadata.merchantUserOps || {}) };
            const merchantKey = String(merchantUser.id);
            merchantUserOps[merchantKey] = {
                ...(merchantUserOps[merchantKey] || {}),
                note: String(note || '').trim()
            };
            return { ...metadata, merchantUserOps };
        });

        return this.getUserDetail(userId, merchantUser);
    }

    async setUserVip(userId, merchantUser) {
        const user = await User.findOne({ where: { id: userId, role: USER_ROLES.USER } });
        if (!user) {
            throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
        }

        await updateUserMetadata(user, (metadata) => {
            const merchantUserOps = { ...(metadata.merchantUserOps || {}) };
            const merchantKey = String(merchantUser.id);
            merchantUserOps[merchantKey] = {
                ...(merchantUserOps[merchantKey] || {}),
                isVip: true
            };
            return { ...metadata, merchantUserOps };
        });

        return this.getUserDetail(userId, merchantUser);
    }

    async setUserBlacklist(userId, merchantUser) {
        const user = await User.findOne({ where: { id: userId, role: USER_ROLES.USER } });
        if (!user) {
            throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
        }

        user.accountStatus = USER_ACCOUNT_STATUS.DISABLED;
        await user.save();

        await updateUserMetadata(user, (metadata) => {
            const merchantUserOps = { ...(metadata.merchantUserOps || {}) };
            const merchantKey = String(merchantUser.id);
            merchantUserOps[merchantKey] = {
                ...(merchantUserOps[merchantKey] || {}),
                blacklistedAt: new Date().toISOString()
            };
            return { ...metadata, merchantUserOps };
        });

        return this.getUserDetail(userId, merchantUser);
    }
}

module.exports = { DesktopUserInsightsService };
