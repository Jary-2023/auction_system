const sequelize = require('../config/database');
const createUser = require('./user');
const createLiveRoom = require('./liveRoom');
const createAuctionItem = require('./auctionItem');
const createAuction = require('./auction');
const createBidRecord = require('./bidRecord');
const createBidRequestToken = require('./bidRequestToken');
const createBidDepositHold = require('./bidDepositHold');
const createSellerDepositHold = require('./sellerDepositHold');
const createOrder = require('./order');
const createAuctionComment = require('./auctionComment');
const createAuctionFavorite = require('./auctionFavorite');
const createAuctionReminder = require('./auctionReminder');
const createMerchantProfile = require('./merchantProfile');
const createPaymentOrder = require('./paymentOrder');
const createDepositLedger = require('./depositLedger');
const createWalletLedger = require('./walletLedger');
const createUserAddress = require('./userAddress');
const createShipment = require('./shipment');
const createAfterSaleRequest = require('./afterSaleRequest');
const createAfterSaleEvidence = require('./afterSaleEvidence');
const createNotification = require('./notification');
const createAuditLog = require('./auditLog');
const createRole = require('./role');
const createPermission = require('./permission');
const createRolePermission = require('./rolePermission');
const createUserRole = require('./userRole');
const createRiskEvent = require('./riskEvent');
const createContentReviewTask = require('./contentReviewTask');
const createWithdrawRequest = require('./withdrawRequest');
const createSettlementStatement = require('./settlementStatement');
const createLiveStreamSession = require('./liveStreamSession');
const createLivePlaybackRecord = require('./livePlaybackRecord');
const createUploadedImage = require('./uploadedImage');
const createCacheInvalidationEvent = require('./cacheInvalidationEvent');
const createPaymentRequestToken = require('./paymentRequestToken');
const createPlatformAccount = require('./platformAccount');
const createAccountLedger = require('./accountLedger');
const createEscrowOrder = require('./escrowOrder');
const createAuctionAssistantSession = require('./auctionAssistantSession');
const createAuctionAssistantMessage = require('./auctionAssistantMessage');
const createPgAsyncJob = require('./pgAsyncJob');
const createPgRealtimeBroadcast = require('./pgRealtimeBroadcast');

const User = createUser(sequelize);
const LiveRoom = createLiveRoom(sequelize);
const AuctionItem = createAuctionItem(sequelize);
const Auction = createAuction(sequelize);
const BidRecord = createBidRecord(sequelize);
const BidRequestToken = createBidRequestToken(sequelize);
const BidDepositHold = createBidDepositHold(sequelize);
const SellerDepositHold = createSellerDepositHold(sequelize);
const Order = createOrder(sequelize);
const AuctionComment = createAuctionComment(sequelize);
const AuctionFavorite = createAuctionFavorite(sequelize);
const AuctionReminder = createAuctionReminder(sequelize);
const MerchantProfile = createMerchantProfile(sequelize);
const PaymentOrder = createPaymentOrder(sequelize);
const DepositLedger = createDepositLedger(sequelize);
const WalletLedger = createWalletLedger(sequelize);
const UserAddress = createUserAddress(sequelize);
const Shipment = createShipment(sequelize);
const AfterSaleRequest = createAfterSaleRequest(sequelize);
const AfterSaleEvidence = createAfterSaleEvidence(sequelize);
const Notification = createNotification(sequelize);
const AuditLog = createAuditLog(sequelize);
const Role = createRole(sequelize);
const Permission = createPermission(sequelize);
const RolePermission = createRolePermission(sequelize);
const UserRole = createUserRole(sequelize);
const RiskEvent = createRiskEvent(sequelize);
const ContentReviewTask = createContentReviewTask(sequelize);
const WithdrawRequest = createWithdrawRequest(sequelize);
const SettlementStatement = createSettlementStatement(sequelize);
const LiveStreamSession = createLiveStreamSession(sequelize);
const LivePlaybackRecord = createLivePlaybackRecord(sequelize);
const UploadedImage = createUploadedImage(sequelize);
const CacheInvalidationEvent = createCacheInvalidationEvent(sequelize);
const PaymentRequestToken = createPaymentRequestToken(sequelize);
const PlatformAccount = createPlatformAccount(sequelize);
const AccountLedger = createAccountLedger(sequelize);
const EscrowOrder = createEscrowOrder(sequelize);
const AuctionAssistantSession = createAuctionAssistantSession(sequelize);
const AuctionAssistantMessage = createAuctionAssistantMessage(sequelize);
const PgAsyncJob = createPgAsyncJob(sequelize);
const PgRealtimeBroadcast = createPgRealtimeBroadcast(sequelize);

User.hasMany(LiveRoom, { foreignKey: 'sellerId', as: 'liveRooms' });
LiveRoom.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
LiveRoom.hasMany(LiveStreamSession, { foreignKey: 'liveRoomId', sourceKey: 'roomKey', as: 'streamSessions' });
LiveStreamSession.belongsTo(LiveRoom, { foreignKey: 'liveRoomId', targetKey: 'roomKey', as: 'liveRoom' });
User.hasMany(LiveStreamSession, { foreignKey: 'sellerId', as: 'streamSessions' });
LiveStreamSession.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
LiveStreamSession.hasMany(LivePlaybackRecord, { foreignKey: 'streamSessionId', as: 'playbackRecords' });
LivePlaybackRecord.belongsTo(LiveStreamSession, { foreignKey: 'streamSessionId', as: 'streamSession' });
User.hasMany(LivePlaybackRecord, { foreignKey: 'sellerId', as: 'playbackRecords' });
LivePlaybackRecord.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
User.hasOne(MerchantProfile, { foreignKey: 'userId', as: 'merchantProfile' });
MerchantProfile.belongsTo(User, { foreignKey: 'userId', as: 'user' });

AuctionItem.hasMany(Auction, { foreignKey: 'itemId', as: 'auctions' });
Auction.belongsTo(AuctionItem, { foreignKey: 'itemId', as: 'item' });
User.hasMany(AuctionItem, { foreignKey: 'sellerId', as: 'items' });
AuctionItem.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
User.hasMany(Auction, { foreignKey: 'sellerId', as: 'ownedAuctions' });
Auction.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });

Auction.hasMany(BidRecord, { foreignKey: 'auctionId', as: 'bids' });
BidRecord.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
BidRecord.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Auction.hasMany(BidRequestToken, { foreignKey: 'auctionId', as: 'bidRequestTokens' });
BidRequestToken.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
User.hasMany(BidRequestToken, { foreignKey: 'userId', as: 'bidRequestTokens' });
BidRequestToken.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Auction.hasMany(BidDepositHold, { foreignKey: 'auctionId', as: 'bidDepositHolds' });
BidDepositHold.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
User.hasMany(BidDepositHold, { foreignKey: 'userId', as: 'bidDepositHolds' });
BidDepositHold.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Order.hasMany(BidDepositHold, { foreignKey: 'orderId', as: 'bidDepositHolds' });
BidDepositHold.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
Auction.hasMany(SellerDepositHold, { foreignKey: 'auctionId', as: 'sellerDepositHolds' });
SellerDepositHold.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
User.hasMany(SellerDepositHold, { foreignKey: 'sellerId', as: 'sellerDepositHolds' });
SellerDepositHold.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
Order.hasMany(SellerDepositHold, { foreignKey: 'orderId', as: 'sellerDepositHolds' });
SellerDepositHold.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

Auction.belongsTo(User, { foreignKey: 'highestBidderId', as: 'highestBidder' });
Auction.hasOne(AuctionAssistantSession, { foreignKey: 'auctionId', as: 'assistantSession' });
AuctionAssistantSession.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
LiveRoom.hasMany(AuctionAssistantSession, { foreignKey: 'liveRoomId', sourceKey: 'roomKey', as: 'assistantSessions' });
AuctionAssistantSession.belongsTo(LiveRoom, { foreignKey: 'liveRoomId', targetKey: 'roomKey', as: 'liveRoom' });
User.hasMany(AuctionAssistantSession, { foreignKey: 'sellerId', as: 'auctionAssistantSessions' });
AuctionAssistantSession.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
AuctionAssistantSession.hasMany(AuctionAssistantMessage, { foreignKey: 'sessionId', as: 'messages' });
AuctionAssistantMessage.belongsTo(AuctionAssistantSession, { foreignKey: 'sessionId', as: 'session' });
AuctionAssistantMessage.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
AuctionAssistantMessage.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
Auction.hasMany(AuctionComment, { foreignKey: 'auctionId', as: 'comments' });
AuctionComment.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
AuctionComment.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(AuctionComment, { foreignKey: 'userId', as: 'auctionComments' });

Auction.hasMany(AuctionFavorite, { foreignKey: 'auctionId', as: 'favorites' });
AuctionFavorite.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
AuctionFavorite.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(AuctionFavorite, { foreignKey: 'userId', as: 'auctionFavorites' });

Auction.hasMany(AuctionReminder, { foreignKey: 'auctionId', as: 'reminders' });
AuctionReminder.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
AuctionReminder.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(AuctionReminder, { foreignKey: 'userId', as: 'auctionReminders' });

Order.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
Order.belongsTo(User, { foreignKey: 'buyerId', as: 'buyer' });
Order.belongsTo(AuctionItem, { foreignKey: 'itemId', as: 'item' });
Order.hasOne(PaymentOrder, { foreignKey: 'orderId', as: 'paymentOrder' });
Order.hasOne(EscrowOrder, { foreignKey: 'orderId', as: 'escrowOrder' });
EscrowOrder.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
EscrowOrder.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
EscrowOrder.belongsTo(User, { foreignKey: 'buyerId', as: 'buyer' });
EscrowOrder.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
PaymentOrder.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
PaymentOrder.belongsTo(User, { foreignKey: 'buyerId', as: 'buyer' });
User.hasMany(PaymentOrder, { foreignKey: 'buyerId', as: 'paymentOrders' });

User.hasMany(DepositLedger, { foreignKey: 'userId', as: 'depositLedgerEntries' });
DepositLedger.belongsTo(User, { foreignKey: 'userId', as: 'user' });
DepositLedger.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

User.hasMany(WalletLedger, { foreignKey: 'userId', as: 'walletLedgerEntries' });
WalletLedger.belongsTo(User, { foreignKey: 'userId', as: 'user' });
WalletLedger.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
WalletLedger.belongsTo(PaymentOrder, { foreignKey: 'paymentOrderId', as: 'paymentOrder' });

PlatformAccount.hasMany(AccountLedger, { foreignKey: 'accountId', as: 'ledgerEntries' });
AccountLedger.belongsTo(PlatformAccount, { foreignKey: 'accountId', as: 'account' });
AccountLedger.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
AccountLedger.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(UserAddress, { foreignKey: 'userId', as: 'addresses' });
UserAddress.belongsTo(User, { foreignKey: 'userId', as: 'user' });

Order.hasOne(Shipment, { foreignKey: 'orderId', as: 'shipment' });
Shipment.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

Order.hasMany(AfterSaleRequest, { foreignKey: 'orderId', as: 'afterSaleRequests' });
AfterSaleRequest.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
AfterSaleRequest.belongsTo(User, { foreignKey: 'buyerId', as: 'buyer' });
User.hasMany(AfterSaleRequest, { foreignKey: 'buyerId', as: 'afterSaleRequests' });
AfterSaleRequest.hasMany(AfterSaleEvidence, { foreignKey: 'afterSaleRequestId', as: 'evidences' });
AfterSaleEvidence.belongsTo(AfterSaleRequest, { foreignKey: 'afterSaleRequestId', as: 'afterSaleRequest' });

User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications' });
Notification.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(WithdrawRequest, { foreignKey: 'userId', as: 'withdrawRequests' });
WithdrawRequest.belongsTo(User, { foreignKey: 'userId', as: 'user' });
WithdrawRequest.belongsTo(User, { foreignKey: 'reviewedBy', as: 'reviewer' });

User.hasMany(SettlementStatement, { foreignKey: 'sellerId', as: 'settlementStatements' });
SettlementStatement.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
SettlementStatement.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

AuditLog.belongsTo(User, { foreignKey: 'actorUserId', as: 'actor' });
User.hasMany(AuditLog, { foreignKey: 'actorUserId', as: 'auditLogs' });

Role.belongsToMany(Permission, { through: RolePermission, foreignKey: 'roleId', otherKey: 'permissionId', as: 'permissions' });
Permission.belongsToMany(Role, { through: RolePermission, foreignKey: 'permissionId', otherKey: 'roleId', as: 'roles' });
User.belongsToMany(Role, { through: UserRole, foreignKey: 'userId', otherKey: 'roleId', as: 'roles' });
Role.belongsToMany(User, { through: UserRole, foreignKey: 'roleId', otherKey: 'userId', as: 'users' });

RiskEvent.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(RiskEvent, { foreignKey: 'userId', as: 'riskEvents' });

module.exports = {
    sequelize,
    User,
    LiveRoom,
    AuctionItem,
    Auction,
    BidRecord,
    BidRequestToken,
    BidDepositHold,
    SellerDepositHold,
    AuctionComment,
    AuctionFavorite,
    AuctionReminder,
    MerchantProfile,
    PaymentOrder,
    DepositLedger,
    WalletLedger,
    UserAddress,
    Shipment,
    AfterSaleRequest,
    AfterSaleEvidence,
    Notification,
    AuditLog,
    Role,
    Permission,
    RolePermission,
    UserRole,
    RiskEvent,
    ContentReviewTask,
    WithdrawRequest,
    SettlementStatement,
    LiveStreamSession,
    LivePlaybackRecord,
    UploadedImage,
    CacheInvalidationEvent,
    PaymentRequestToken,
    PlatformAccount,
    AccountLedger,
    EscrowOrder,
    AuctionAssistantSession,
    AuctionAssistantMessage,
    PgAsyncJob,
    PgRealtimeBroadcast,
    Order
};
