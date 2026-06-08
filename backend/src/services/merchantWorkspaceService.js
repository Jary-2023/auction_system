const { Notification, MerchantProfile, Auction, LiveRoom } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { parseUserMetadata, updateUserMetadata } = require('../utils/userMetadata');

const defaultTheme = {
    platformName: '【平台名称】',
    merchantSubtitle: '直播拍卖｜商家后台',
    primaryColor: '#ff2d55',
    accentColor: '#7c4dff',
    compactMode: true
};

class MerchantWorkspaceService {
    async getWorkspaceProfile(user) {
        const [merchantProfile, unreadNotificationCount, unreadMessageCount, liveRoomCount, activeAuctionCount] = await Promise.all([
            MerchantProfile.findOne({ where: { userId: user.id } }),
            Notification.count({ where: { userId: user.id, isRead: false } }),
            Notification.count({ where: { userId: user.id, isRead: false, type: 'message' } }),
            LiveRoom.count({ where: { sellerId: user.id } }),
            Auction.count({
                where: {
                    sellerId: user.id,
                    status: [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED]
                }
            })
        ]);

        return {
            platformName: '【平台名称】',
            storeName: merchantProfile?.storeName || user.displayName || user.username,
            storeAvatar: user.avatarUrl || '',
            merchantRoleName: '商家后台',
            liveStatus: activeAuctionCount > 0 ? '直播中' : liveRoomCount > 0 ? '待开播' : '未开播',
            unreadNotificationCount,
            unreadMessageCount,
            currentWorkspaceTitle: '商家后台控制台'
        };
    }

    async getWorkspaceTheme(user) {
        const metadata = parseUserMetadata(user);
        return {
            ...defaultTheme,
            ...(metadata.workspaceTheme && typeof metadata.workspaceTheme === 'object' ? metadata.workspaceTheme : {})
        };
    }

    async updateWorkspaceTheme(user, payload = {}) {
        await updateUserMetadata(user, (metadata) => ({
            ...metadata,
            workspaceTheme: {
                ...defaultTheme,
                ...(metadata.workspaceTheme && typeof metadata.workspaceTheme === 'object' ? metadata.workspaceTheme : {}),
                ...(payload || {})
            }
        }));

        const refreshed = await user.reload();
        return this.getWorkspaceTheme(refreshed);
    }
}

module.exports = { MerchantWorkspaceService };
