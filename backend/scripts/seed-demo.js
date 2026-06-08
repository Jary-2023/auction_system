const {
    sequelize,
    User,
    LiveRoom,
    AuctionItem,
    Auction,
    BidRecord,
    Order,
    MerchantProfile,
    PaymentOrder,
    DepositLedger,
    WalletLedger,
    UserAddress,
    Shipment,
    AfterSaleRequest,
    AfterSaleEvidence,
    Notification,
    Role,
    Permission,
    RolePermission,
    UserRole,
    ContentReviewTask,
    WithdrawRequest
} = require('../src/models');
const { hashPassword } = require('../src/services/authService');
const { USER_ROLES, USER_ACCOUNT_STATUS, AUCTION_STATUS, PAYMENT_STATUS, SHIPPING_STATUS } = require('../src/constants');
const { runMigrations } = require('./migrate-core');
const { logger } = require('../src/lib/logger');

async function upsertUser(where, payload) {
    const existing = await User.findOne({ where });
    if (existing) {
        await existing.update(payload);
        return existing;
    }
    return User.create(payload);
}

async function clearDemoData() {
    await AfterSaleEvidence.destroy({ where: {}, truncate: true, cascade: true });
    await AfterSaleRequest.destroy({ where: {}, truncate: true, cascade: true });
    await Shipment.destroy({ where: {}, truncate: true, cascade: true });
    await PaymentOrder.destroy({ where: {}, truncate: true, cascade: true });
    await WalletLedger.destroy({ where: {}, truncate: true, cascade: true });
    await DepositLedger.destroy({ where: {}, truncate: true, cascade: true });
    await Notification.destroy({ where: {}, truncate: true, cascade: true });
    await UserAddress.destroy({ where: {}, truncate: true, cascade: true });
    await WithdrawRequest.destroy({ where: {}, truncate: true, cascade: true });
    await ContentReviewTask.destroy({ where: {}, truncate: true, cascade: true });
    await UserRole.destroy({ where: {}, truncate: true, cascade: true });
    await RolePermission.destroy({ where: {}, truncate: true, cascade: true });
    await Permission.destroy({ where: {}, truncate: true, cascade: true });
    await Role.destroy({ where: {}, truncate: true, cascade: true });
    await MerchantProfile.destroy({ where: {}, truncate: true, cascade: true });
    await Order.destroy({ where: {}, truncate: true, cascade: true });
    await BidRecord.destroy({ where: {}, truncate: true, cascade: true });
    await Auction.destroy({ where: {}, truncate: true, cascade: true });
    await AuctionItem.destroy({ where: {}, truncate: true, cascade: true });
    await LiveRoom.destroy({ where: {}, truncate: true, cascade: true });
}

async function seed() {
    await runMigrations({ allowSyncFallback: true });
    await clearDemoData();

    const user = await upsertUser(
        { username: 'demo_user' },
        {
            username: 'demo_user',
            passwordHash: hashPassword('demo123456'),
            displayName: 'Demo User',
            role: USER_ROLES.USER,
            accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
            bidDepositBalance: 6000,
            sellerDepositPaid: false,
            sellerDepositAmount: 0,
            sellerApplicationStatus: 'NONE',
            sellerApplicationPayload: null
        }
    );

    const merchant = await upsertUser(
        { username: 'demo_merchant' },
        {
            username: 'demo_merchant',
            passwordHash: hashPassword('merchant123456'),
            displayName: 'Demo Merchant',
            role: USER_ROLES.MERCHANT_ADMIN,
            accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
            bidDepositBalance: 10000,
            sellerDepositPaid: true,
            sellerDepositAmount: 5000,
            sellerApplicationStatus: 'PAID',
            sellerApplicationPayload: JSON.stringify({
                companyName: 'Demo Merchant Ltd.',
                contactName: 'Demo Merchant',
                contactPhone: '13800000000',
                primaryCategory: 'Jewelry',
                secondaryCategory: 'Jade',
                liveAnnouncement: 'Tonight auction starts at 20:00',
                depositRule: 'Bid deposit varies by lot',
                storeIntro: 'Curated live auction merchant'
            })
        }
    );

    const platformAdmin = await upsertUser(
        { username: 'demo_admin' },
        {
            username: 'demo_admin',
            passwordHash: hashPassword('admin123456'),
            displayName: 'Demo Platform Admin',
            role: USER_ROLES.PLATFORM_ADMIN,
            accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
            bidDepositBalance: 0,
            sellerDepositPaid: false,
            sellerDepositAmount: 0,
            sellerApplicationStatus: 'NONE',
            sellerApplicationPayload: null
        }
    );

    const merchantRole = await Role.create({ code: 'merchant_admin', name: 'Merchant Admin' });
    const platformRole = await Role.create({ code: 'platform_admin', name: 'Platform Admin' });
    const [orderPermission, financePermission, userPermission, reviewPermission] = await Promise.all([
        Permission.create({ code: 'order.manage', name: 'Order Manage' }),
        Permission.create({ code: 'finance.view', name: 'Finance View' }),
        Permission.create({ code: 'user.manage', name: 'User Manage' }),
        Permission.create({ code: 'review.manage', name: 'Review Manage' })
    ]);

    await RolePermission.bulkCreate([
        { roleId: merchantRole.id, permissionId: orderPermission.id },
        { roleId: merchantRole.id, permissionId: financePermission.id },
        { roleId: merchantRole.id, permissionId: userPermission.id },
        { roleId: platformRole.id, permissionId: reviewPermission.id },
        { roleId: platformRole.id, permissionId: financePermission.id }
    ]);
    await UserRole.bulkCreate([
        { userId: merchant.id, roleId: merchantRole.id },
        { userId: platformAdmin.id, roleId: platformRole.id }
    ]);

    await MerchantProfile.create({
        userId: merchant.id,
        storeName: 'Demo Merchant Store',
        companyName: 'Demo Merchant Ltd.',
        contactName: 'Demo Merchant',
        contactPhone: '13800000000',
        licenseNumber: 'LICENSE-DEMO-001',
        reviewStatus: 'approved'
    });

    await UserAddress.create({
        userId: user.id,
        receiverName: 'Demo User',
        receiverPhone: '13800000001',
        province: 'Shanghai',
        city: 'Shanghai',
        district: 'Pudong',
        detailAddress: 'Demo Street 100',
        isDefault: true
    });

    await DepositLedger.create({
        userId: user.id,
        type: 'topup',
        amount: 6000,
        balanceAfter: 6000,
        note: 'Initial bid deposit'
    });

    const liveRoom = await LiveRoom.create({
        sellerId: merchant.id,
        roomKey: 'demo-room-001',
        title: 'Demo Night Auction',
        description: 'Prime lots and premium collectibles',
        coverImageUrl: 'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1200&q=80',
        scheduledStartTime: new Date(Date.now() + 60 * 60 * 1000),
        scheduledEndTime: new Date(Date.now() + 4 * 60 * 60 * 1000),
        autoStartNextLotEnabled: true,
        autoStartNextLotDelaySeconds: 5,
        status: 'UPCOMING'
    });

    const itemSeeds = [
        {
            name: 'Imperial Porcelain Vase',
            category: 'Ceramics',
            imageUrl: 'https://images.unsplash.com/photo-1577083552431-6e5fd01988ec?auto=format&fit=crop&w=900&q=80',
            description: 'Classic premium porcelain vase'
        },
        {
            name: 'Gold Mechanical Watch',
            category: 'Watch',
            imageUrl: 'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=900&q=80',
            description: 'Limited mechanical watch'
        },
        {
            name: 'Contemporary Oil Painting',
            category: 'Art',
            imageUrl: 'https://images.unsplash.com/photo-1547891654-e66ed7ebb968?auto=format&fit=crop&w=900&q=80',
            description: 'Large format modern oil painting'
        }
    ];

    const items = [];
    for (const itemSeed of itemSeeds) {
        // eslint-disable-next-line no-await-in-loop
        const item = await AuctionItem.create({
            sellerId: merchant.id,
            name: itemSeed.name,
            category: itemSeed.category,
            imageUrl: itemSeed.imageUrl,
            imageUrls: [itemSeed.imageUrl],
            description: itemSeed.description
        });
        items.push(item);
    }

    const now = Date.now();
    const auctions = [];
    const auctionSeeds = [
        {
            item: items[0],
            title: 'Imperial Porcelain Vase Special',
            status: AUCTION_STATUS.ACTIVE,
            startingPrice: 80000,
            currentPrice: 128000,
            startTime: new Date(now - 30 * 60 * 1000),
            endTime: new Date(now + 60 * 60 * 1000),
            highestBidderId: user.id,
            lotOrder: 1
        },
        {
            item: items[1],
            title: 'Gold Mechanical Watch Showcase',
            status: AUCTION_STATUS.SCHEDULED,
            startingPrice: 30000,
            currentPrice: 30000,
            startTime: new Date(now + 2 * 60 * 60 * 1000),
            endTime: new Date(now + 3 * 60 * 60 * 1000),
            highestBidderId: null,
            lotOrder: 2
        },
        {
            item: items[2],
            title: 'Contemporary Oil Painting Preview',
            status: AUCTION_STATUS.DRAFT,
            startingPrice: 50000,
            currentPrice: 50000,
            startTime: new Date(now + 24 * 60 * 60 * 1000),
            endTime: new Date(now + 25 * 60 * 60 * 1000),
            highestBidderId: null,
            lotOrder: 3
        }
    ];

    for (const seedItem of auctionSeeds) {
        // eslint-disable-next-line no-await-in-loop
        const auction = await Auction.create({
            liveRoomId: liveRoom.roomKey,
            liveRoomTitle: liveRoom.title,
            autoStartNextLotEnabled: true,
            autoStartNextLotDelaySeconds: 5,
            lotOrder: seedItem.lotOrder,
            itemId: seedItem.item.id,
            sellerId: merchant.id,
            title: seedItem.title,
            startingPrice: seedItem.startingPrice,
            incrementAmount: 1000,
            ceilingPrice: seedItem.startingPrice * 5,
            startTime: seedItem.startTime,
            endTime: seedItem.endTime,
            extensionSeconds: 10,
            extensionTriggerSeconds: 20,
            status: seedItem.status,
            currentPrice: seedItem.currentPrice,
            highestBidderId: seedItem.highestBidderId,
            resultMessage: null
        });
        auctions.push(auction);
    }

    await BidRecord.bulkCreate([
        {
            auctionId: auctions[0].id,
            userId: user.id,
            bidPrice: 120000,
            idempotencyKey: 'seed-bid-001'
        },
        {
            auctionId: auctions[0].id,
            userId: user.id,
            bidPrice: 128000,
            idempotencyKey: 'seed-bid-002'
        }
    ]);

    const order = await Order.create({
        auctionId: auctions[0].id,
        itemId: items[0].id,
        buyerId: user.id,
        finalPrice: 128000,
        paymentStatus: PAYMENT_STATUS.PAID,
        shippingStatus: SHIPPING_STATUS.PREPARING,
        sellerNote: 'Seed order',
        receiverName: 'Demo User',
        receiverPhone: '13800000001',
        receiverAddress: 'Shanghai Demo Street 100'
    });

    const paymentOrder = await PaymentOrder.create({
        orderId: order.id,
        buyerId: user.id,
        amount: 128000,
        status: 'paid',
        paymentChannel: 'mock_gateway',
        externalPaymentNo: `PAY-${order.id}-SEED`,
        paidAt: new Date()
    });

    await WalletLedger.create({
        userId: user.id,
        orderId: order.id,
        paymentOrderId: paymentOrder.id,
        type: 'payment',
        amount: 128000,
        note: 'Seed payment'
    });

    await Shipment.create({
        orderId: order.id,
        courierCompany: 'SF Express',
        trackingNo: 'SF-SEED-001',
        status: 'shipped',
        shippedAt: new Date()
    });

    const afterSale = await AfterSaleRequest.create({
        orderId: order.id,
        buyerId: user.id,
        type: 'refund',
        reason: 'Seed after-sale example',
        status: 'pending'
    });

    await AfterSaleEvidence.create({
        afterSaleRequestId: afterSale.id,
        fileUrl: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=400&q=80',
        fileType: 'image'
    });

    await WithdrawRequest.create({
        userId: merchant.id,
        amount: 5000,
        status: 'pending',
        bankAccountName: 'Demo Merchant Store',
        bankAccountNo: '6222000012345678',
        reviewNote: ''
    });

    await ContentReviewTask.bulkCreate([
        {
            entityType: 'auction_item',
            entityId: String(items[0].id),
            reviewType: 'manual',
            status: 'pending',
            comment: ''
        },
        {
            entityType: 'auction_comment',
            entityId: 'comment-seed-001',
            reviewType: 'manual',
            status: 'pending',
            comment: ''
        }
    ]);

    await Notification.bulkCreate([
        {
            userId: user.id,
            title: '订单支付成功',
            content: `订单 ${order.id} 已支付完成。`,
            type: 'payment',
            isRead: false
        },
        {
            userId: user.id,
            title: '物流已发出',
            content: `订单 ${order.id} 已发货，运单号 SF-SEED-001。`,
            type: 'shipment',
            isRead: false
        }
    ]);

    logger.info({
        accounts: [
            { username: 'demo_user', password: 'demo123456', role: 'user' },
            { username: 'demo_merchant', password: 'merchant123456', role: 'merchant_admin' },
            { username: 'demo_admin', password: 'admin123456', role: 'platform_admin' }
        ]
    }, 'demo seed completed');
}

seed()
    .then(async () => {
        await sequelize.close();
        process.exit(0);
    })
    .catch(async (error) => {
        logger.error({ error }, 'demo seed failed');
        await sequelize.close();
        process.exit(1);
    });
