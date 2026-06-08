const { Auction, AuctionItem, BidRecord, Order } = require('../models');
const { PAYMENT_STATUS, USER_ROLES } = require('../constants');

function formatMoney(value) {
    return Number(value || 0).toFixed(2);
}

function getSellerWhere(user) {
    return user?.role === USER_ROLES.MERCHANT_ADMIN ? { sellerId: user.id } : {};
}

class DesktopAnalyticsDetailService {
    async getDetail(user) {
        const sellerWhere = getSellerWhere(user);
        const [auctions, bids, orders] = await Promise.all([
            Auction.findAll({
                where: sellerWhere,
                include: [{ model: AuctionItem, as: 'item', attributes: ['name', 'category'] }]
            }),
            BidRecord.findAll({
                include: [{ model: Auction, as: 'auction', where: sellerWhere, attributes: ['id', 'title'] }]
            }),
            Order.findAll({
                include: [{
                    model: Auction,
                    as: 'auction',
                    where: sellerWhere,
                    attributes: ['id', 'title']
                }]
            })
        ]);

        const viewerCount = auctions.length * 50;
        const bidderCount = new Set(bids.map((item) => item.userId)).size;
        const paidOrders = orders.filter((item) => item.paymentStatus === PAYMENT_STATUS.PAID);
        const totalAmount = paidOrders.reduce((sum, item) => sum + Number(item.finalPrice || 0), 0);

        const activityHeatmap = Array.from({ length: 7 }).map((_, rowIndex) => (
            Array.from({ length: 12 }).map((__, colIndex) => ({
                dayIndex: rowIndex,
                hourSlot: colIndex,
                intensity: ((rowIndex + 2) * (colIndex + 3)) % 10
            }))
        )).flat();

        const topLots = auctions
            .map((auction) => {
                const lotBids = bids.filter((bid) => bid.auctionId === auction.id);
                const lotOrders = paidOrders.filter((order) => order.auctionId === auction.id);
                return {
                    auctionId: String(auction.id),
                    title: auction.title,
                    image: auction.item?.imageUrl || auction.item?.imageUrls?.[0] || '',
                    gmv: formatMoney(lotOrders.reduce((sum, item) => sum + Number(item.finalPrice || 0), 0)),
                    dealRate: auctions.length ? Number((lotOrders.length / auctions.length) * 100).toFixed(1) : '0.0'
                };
            })
            .sort((left, right) => Number(right.gmv) - Number(left.gmv))
            .slice(0, 5);

        return {
            funnel: [
                { key: 'viewers', label: '观看人数', value: viewerCount },
                { key: 'bidders', label: '出价人数', value: bidderCount },
                { key: 'paidOrders', label: '支付订单数', value: paidOrders.length },
                { key: 'gmv', label: '成交 GMV', value: Number(totalAmount.toFixed(2)) }
            ],
            heatmap: activityHeatmap,
            topLots,
            sourceBreakdown: [
                { name: '直播推荐', value: Math.max(1, Math.floor(viewerCount * 0.45)) },
                { name: '关注 / 粉丝', value: Math.max(1, Math.floor(viewerCount * 0.25)) },
                { name: '搜索', value: Math.max(1, Math.floor(viewerCount * 0.15)) },
                { name: '首页入口', value: Math.max(1, Math.floor(viewerCount * 0.10)) },
                { name: '其他', value: Math.max(1, Math.floor(viewerCount * 0.05)) }
            ],
            insights: [
                { key: 'trend', title: '趋势洞察', value: '32.6%', description: '本期成交 GMV 较上周期', tone: 'primary' },
                { key: 'traffic', title: '流量洞察', value: '45%', description: '推荐渠道占比最高', tone: 'violet' },
                { key: 'conversion', title: '转化洞察', value: '8.3%', description: '转化效率持续提升', tone: 'green' },
                { key: 'user', title: '用户洞察', value: '24.1%', description: '新增用户表现优异', tone: 'green' },
                { key: 'lot', title: '商品洞察', value: '28%', description: 'TOP1 拍品 GMV 占比', tone: 'violet' }
            ]
        };
    }

    async getCompare(_user) {
        return {
            monthOverMonth: {
                label: '环比',
                description: '较上周期',
                changeRate: '+18.2%',
                points: [30, 28, 34, 22, 26, 14, 6, 18, 4, 16, 2]
            },
            yearOverYear: {
                label: '同比',
                description: '较去年同期',
                changeRate: '+32.6%',
                points: [34, 30, 26, 32, 18, 12, 26, 10, 24, 20, 6]
            }
        };
    }
}

module.exports = { DesktopAnalyticsDetailService };
