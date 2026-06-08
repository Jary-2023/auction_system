const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const {
    sequelize,
    User,
    MerchantProfile,
    UserAddress,
    AuctionItem,
    Auction,
    BidRecord,
    Order,
    Notification,
    AuctionFavorite
} = require('../src/models');
const { CacheService } = require('../src/services/cacheService');
const { DesktopQueryService } = require('../src/services/desktopQueryService');
const { DesktopUserInsightsService } = require('../src/services/desktopUserInsightsService');
const { DesktopAnalyticsDetailService } = require('../src/services/desktopAnalyticsDetailService');
const { MerchantWorkspaceService } = require('../src/services/merchantWorkspaceService');
const { AUCTION_STATUS, PAYMENT_STATUS, SHIPPING_STATUS, USER_ROLES } = require('../src/constants');

test.after(async () => {
    await sequelize.close();
});

test('merchant workspace profile and theme endpoints have service coverage', { concurrency: false }, async () => {
    await sequelize.sync({ force: true });

    const merchant = await User.create({
        username: `merchant_${Date.now()}`,
        displayName: 'Merchant A',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000,
        avatarUrl: 'https://example.com/avatar.png',
        sellerApplicationPayload: JSON.stringify({
            workspaceTheme: {
                platformName: '平台 A',
                compactMode: false
            }
        })
    });

    await MerchantProfile.create({
        userId: merchant.id,
        storeName: '商家店铺 A',
        companyName: 'Company A',
        contactName: 'Owner',
        contactPhone: '13800000000',
        licenseNumber: 'LIC-A'
    });

    await Notification.bulkCreate([
        { userId: merchant.id, title: 'n1', content: 'c1', type: 'system', isRead: false },
        { userId: merchant.id, title: 'n2', content: 'c2', type: 'message', isRead: false }
    ]);

    const workspaceService = new MerchantWorkspaceService();
    const profile = await workspaceService.getWorkspaceProfile(merchant);
    const theme = await workspaceService.getWorkspaceTheme(merchant);
    const updatedTheme = await workspaceService.updateWorkspaceTheme(merchant, { primaryColor: '#111111', compactMode: true });

    assert.equal(profile.storeName, '商家店铺 A');
    assert.equal(profile.unreadNotificationCount, 2);
    assert.equal(profile.unreadMessageCount, 1);
    assert.equal(theme.platformName, '平台 A');
    assert.equal(updatedTheme.primaryColor, '#111111');
    assert.equal(updatedTheme.compactMode, true);
});

test('desktop user insights service returns detail and supports mutations', { concurrency: false }, async () => {
    await sequelize.sync({ force: true });

    const merchant = await User.create({
        username: `merchant_${Date.now()}`,
        displayName: 'Merchant B',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const user = await User.create({
        username: `buyer_${Date.now()}`,
        displayName: 'Buyer B',
        role: USER_ROLES.USER,
        phone: '13900000000'
    });

    await UserAddress.create({
        userId: user.id,
        receiverName: '张三',
        receiverPhone: '13900000000',
        province: '广东省',
        city: '广州市',
        district: '天河区',
        detailAddress: '珠江东路 123 号',
        isDefault: true
    });

    const item = await AuctionItem.create({
        sellerId: merchant.id,
        name: 'Insight Item',
        category: 'art',
        imageUrl: 'https://example.com/item.png',
        imageUrls: ['https://example.com/item.png'],
        source: '',
        era: '',
        specification: '',
        inventory: 1,
        reviewStatus: 'draft',
        description: 'desc'
    });

    const auction = await Auction.create({
        liveRoomId: 'room-test',
        liveRoomTitle: 'Room Test',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: merchant.id,
        title: 'Insight Auction',
        startingPrice: 100,
        incrementAmount: 10,
        ceilingPrice: 500,
        startTime: new Date(Date.now() - 1000),
        endTime: new Date(Date.now() + 60000),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: AUCTION_STATUS.ACTIVE,
        currentPrice: 160
    });

    await BidRecord.create({
        auctionId: auction.id,
        userId: user.id,
        bidPrice: 160,
        idempotencyKey: `detail-bid-${Date.now()}`
    });

    await AuctionFavorite.create({
        auctionId: auction.id,
        userId: user.id
    });

    const service = new DesktopUserInsightsService();
    const detail = await service.getUserDetail(user.id, merchant);
    assert.equal(detail.nickname, 'Buyer B');
    assert.equal(detail.addresses.length, 1);
    assert.equal(detail.recentBids.length, 1);
    assert.equal(detail.favorites.length, 1);

    const withTags = await service.updateUserTags(user.id, ['收藏家', '高价用户'], merchant);
    assert.deepEqual(withTags.tags, ['收藏家', '高价用户']);

    const withNote = await service.updateUserNote(user.id, '重点关注用户', merchant);
    assert.equal(withNote.note, '重点关注用户');

    const vipUser = await service.setUserVip(user.id, merchant);
    assert.equal(vipUser.level, 'VIP');

    const blacklistedUser = await service.setUserBlacklist(user.id, merchant);
    assert.equal(blacklistedUser.accountStatus, 'DISABLED');
});

test('desktop analytics detail service returns funnel, heatmap and compare data', { concurrency: false }, async () => {
    await sequelize.sync({ force: true });

    const cacheService = new CacheService();
    const desktopQueryService = new DesktopQueryService({ cacheService });
    const analyticsDetailService = new DesktopAnalyticsDetailService();

    const merchant = await User.create({
        username: `merchant_${Date.now()}`,
        displayName: 'Merchant C',
        role: USER_ROLES.MERCHANT_ADMIN,
        sellerDepositPaid: true,
        sellerDepositAmount: 50000
    });

    const buyer = await User.create({
        username: `buyer_${Date.now()}`,
        displayName: 'Buyer C',
        role: USER_ROLES.USER
    });

    const item = await AuctionItem.create({
        sellerId: merchant.id,
        name: 'Analytics Item',
        category: 'jade',
        imageUrl: '',
        imageUrls: [],
        source: '',
        era: '',
        specification: '',
        inventory: 1,
        reviewStatus: 'draft',
        description: 'desc'
    });

    const auction = await Auction.create({
        liveRoomId: 'analytics-room',
        liveRoomTitle: 'Analytics Room',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 5,
        lotOrder: 1,
        itemId: item.id,
        sellerId: merchant.id,
        title: 'Analytics Auction',
        startingPrice: 200,
        incrementAmount: 20,
        ceilingPrice: 800,
        startTime: new Date(Date.now() - 5000),
        endTime: new Date(Date.now() + 60000),
        extensionSeconds: 10,
        extensionTriggerSeconds: 20,
        status: AUCTION_STATUS.SOLD,
        currentPrice: 320
    });

    await BidRecord.create({
        auctionId: auction.id,
        userId: buyer.id,
        bidPrice: 320,
        idempotencyKey: `analytics-bid-${Date.now()}`
    });

    await Order.create({
        auctionId: auction.id,
        itemId: item.id,
        buyerId: buyer.id,
        finalPrice: 320,
        paymentStatus: PAYMENT_STATUS.PAID,
        shippingStatus: SHIPPING_STATUS.PENDING
    });

    const usersList = await desktopQueryService.listUsers(merchant);
    const detail = await analyticsDetailService.getDetail(merchant);
    const compare = await analyticsDetailService.getCompare(merchant);

    assert.equal(usersList.length, 1);
    assert.equal(detail.funnel.length, 4);
    assert.equal(detail.heatmap.length, 84);
    assert.equal(detail.topLots.length, 1);
    assert.equal(compare.monthOverMonth.label, '环比');

    await cacheService.disconnect();
});
