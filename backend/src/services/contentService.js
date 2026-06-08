const { Op } = require('sequelize');
const { Auction, AuctionItem, LiveRoom, User, MerchantProfile } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');

const userHelpArticles = [
    {
        id: 'user-help-join',
        title: '如何参与直播竞拍',
        description: '完成登录、缴纳保证金、进入直播间并按加价规则参与出价。',
        content: '登录后可在直播拍卖详情页查看当前价、倒计时和出价记录。出价前请确认保证金状态与加价幅度。'
    },
    {
        id: 'user-help-deposit',
        title: '保证金与出价规则',
        description: '不同专场会根据品类和商家规则要求不同保证金。',
        content: '保证金充足后才可参与竞拍。若出价失败，请根据系统返回的下一口价格继续提交。'
    },
    {
        id: 'user-help-order',
        title: '成交后付款与发货',
        description: '成交后系统会生成订单，按时付款后由商家安排发货。',
        content: '订单支付状态和物流履约状态可在订单中心查看。'
    },
    {
        id: 'user-help-favorite',
        title: '收藏与开拍提醒',
        description: '可收藏关注拍品，并在开拍前收到提醒。',
        content: '提醒、收藏和消息通知能力已预留，可继续扩展消息中心。'
    },
    {
        id: 'user-help-dispute',
        title: '争议处理与售后',
        description: '涉及商品争议、取消订单或售后问题时，请联系平台客服。',
        content: '帮助中心可与客服系统或 CMS 接口对接。'
    }
];

const merchantHelpArticles = [
    {
        id: 'merchant-help-live',
        title: '开播流程',
        description: '创建直播间、配置专场、上架拍品并按计划开播。',
        content: '建议在开播前完成封面、公告、拍品排序与自动接续设置。'
    },
    {
        id: 'merchant-help-review',
        title: '拍品审核',
        description: '完善拍品资料、图片与描述，确保基础信息完整。',
        content: '平台可继续扩展审核状态流与审核意见记录。'
    },
    {
        id: 'merchant-help-order',
        title: '订单履约',
        description: '成交后及时确认付款、发货和售后处理。',
        content: '后台订单管理页已经支持查看订单状态与履约状态。'
    },
    {
        id: 'merchant-help-finance',
        title: '财务结算',
        description: '成交金额、服务费与待结算金额统一在财务中心查看。',
        content: '财务数据当前按订单聚合生成，后续可接真实财务流水。'
    },
    {
        id: 'merchant-help-data',
        title: '数据指标',
        description: '观看、出价与成交趋势可以在数据中心查看。',
        content: '图表已接真实后端接口，可继续升级到更细粒度的统计口径。'
    },
    {
        id: 'merchant-help-permission',
        title: '账号权限',
        description: '商家权限需先完成申请和保证金缴纳。',
        content: '角色体系当前包含普通用户、商家后台和平台管理员。'
    }
];

class ContentService {
    async listUpcomingLots(scope = 'today') {
        const now = Date.now();
        const rangeEnd = scope === 'today'
            ? now + 24 * 60 * 60 * 1000
            : scope === 'tomorrow'
                ? now + 48 * 60 * 60 * 1000
                : now + 7 * 24 * 60 * 60 * 1000;
        const rangeStart = scope === 'tomorrow' ? now + 24 * 60 * 60 * 1000 : now;

        const auctions = await Auction.findAll({
            where: {
                status: {
                    [Op.in]: [AUCTION_STATUS.DRAFT, AUCTION_STATUS.SCHEDULED]
                },
                startTime: {
                    [Op.gte]: new Date(rangeStart),
                    [Op.lte]: new Date(rangeEnd)
                }
            },
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] }
            ],
            order: [['startTime', 'ASC']]
        });

        return auctions.map((auction) => ({
            id: String(auction.id),
            lotNo: `LOT-${String(auction.id).padStart(6, '0')}`,
            title: auction.title,
            category: auction.item?.category || 'uncategorized',
            image: auction.item?.imageUrl || auction.item?.imageUrls?.[0] || '',
            currentPrice: Number(auction.currentPrice || auction.startingPrice).toFixed(2),
            startPrice: Number(auction.startingPrice || 0).toFixed(2),
            status: 'upcoming',
            bidCount: '0',
            watchCount: '0',
            startTime: auction.startTime,
            sellerName: auction.seller?.displayName || auction.seller?.username || ''
        }));
    }

    async listTreasureLots() {
        const auctions = await Auction.findAll({
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] }
            ],
            order: [['currentPrice', 'DESC']],
            limit: 6
        });

        return auctions.map((auction) => ({
            id: String(auction.id),
            lotNo: `LOT-${String(auction.id).padStart(6, '0')}`,
            title: auction.title,
            category: auction.item?.category || 'uncategorized',
            image: auction.item?.imageUrl || auction.item?.imageUrls?.[0] || '',
            currentPrice: Number(auction.currentPrice || auction.startingPrice).toFixed(2),
            startPrice: Number(auction.startingPrice || 0).toFixed(2),
            status: auction.status === AUCTION_STATUS.SOLD
                ? 'sold'
                : [AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(auction.status)
                    ? 'bidding'
                    : auction.status === AUCTION_STATUS.FAILED
                        ? 'passed'
                        : [AUCTION_STATUS.SCHEDULED, AUCTION_STATUS.DRAFT, AUCTION_STATUS.PAUSED].includes(auction.status)
                            ? 'upcoming'
                            : 'ended',
            bidCount: '0',
            watchCount: '0',
            startTime: auction.startTime,
            sellerName: auction.seller?.displayName || auction.seller?.username || ''
        }));
    }

    listHelpArticles(role = 'user') {
        return role === 'merchant_admin' ? merchantHelpArticles : userHelpArticles;
    }

    async getMerchantSettings(userId) {
        const user = await User.findByPk(userId, {
            include: [{ model: MerchantProfile, as: 'merchantProfile' }]
        });
        if (!user) {
            throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
        }

        let sellerApplicationPayload = {};
        if (user.sellerApplicationPayload) {
          try {
              sellerApplicationPayload = JSON.parse(user.sellerApplicationPayload);
          } catch {
              sellerApplicationPayload = {};
          }
        }

        return {
            storeName: user.merchantProfile?.storeName || user.displayName || '',
            avatarUrl: user.merchantProfile?.avatarUrl || user.avatarUrl || '',
            liveAnnouncement: sellerApplicationPayload.liveAnnouncement || '',
            depositRule: sellerApplicationPayload.depositRule || 'Default deposit rule',
            supportContact: sellerApplicationPayload.contactPhone || '',
            companyName: sellerApplicationPayload.companyName || '',
            storeIntro: sellerApplicationPayload.storeIntro || ''
        };
    }

    async updateMerchantSettings(userId, payload) {
        const user = await User.findByPk(userId, {
            include: [{ model: MerchantProfile, as: 'merchantProfile' }]
        });
        if (!user) {
            throw new HttpError(404, 'user not found', 'USER_NOT_FOUND');
        }

        let sellerApplicationPayload = {};
        if (user.sellerApplicationPayload) {
          try {
              sellerApplicationPayload = JSON.parse(user.sellerApplicationPayload);
          } catch {
              sellerApplicationPayload = {};
          }
        }

        user.displayName = String(payload.storeName || user.displayName || '').trim() || user.displayName;
        user.sellerApplicationPayload = JSON.stringify({
            ...sellerApplicationPayload,
            liveAnnouncement: String(payload.liveAnnouncement || sellerApplicationPayload.liveAnnouncement || '').trim(),
            depositRule: String(payload.depositRule || sellerApplicationPayload.depositRule || '').trim(),
            contactPhone: String(payload.supportContact || sellerApplicationPayload.contactPhone || '').trim(),
            companyName: String(payload.companyName || sellerApplicationPayload.companyName || '').trim(),
            storeIntro: String(payload.storeIntro || sellerApplicationPayload.storeIntro || '').trim(),
            updatedAt: new Date().toISOString()
        });

        await user.save();
        if (user.merchantProfile) {
            user.merchantProfile.storeName = String(payload.storeName || user.merchantProfile.storeName || user.displayName || '').trim();
            user.merchantProfile.contactPhone = String(payload.supportContact || user.merchantProfile.contactPhone || '').trim();
            user.merchantProfile.companyName = String(payload.companyName || user.merchantProfile.companyName || '').trim();
            user.merchantProfile.avatarUrl = String(payload.avatarUrl || user.avatarUrl || user.merchantProfile.avatarUrl || '').trim();
            await user.merchantProfile.save();
        }
        return this.getMerchantSettings(userId);
    }
}

module.exports = { ContentService };
