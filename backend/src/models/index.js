const sequelize = require('../config/database');
const createUser = require('./user');
const createAuctionItem = require('./auctionItem');
const createAuction = require('./auction');
const createBidRecord = require('./bidRecord');
const createOrder = require('./order');

const User = createUser(sequelize);
const AuctionItem = createAuctionItem(sequelize);
const Auction = createAuction(sequelize);
const BidRecord = createBidRecord(sequelize);
const Order = createOrder(sequelize);

AuctionItem.hasMany(Auction, { foreignKey: 'itemId', as: 'auctions' });
Auction.belongsTo(AuctionItem, { foreignKey: 'itemId', as: 'item' });
User.hasMany(Auction, { foreignKey: 'sellerId', as: 'ownedAuctions' });
Auction.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });

Auction.hasMany(BidRecord, { foreignKey: 'auctionId', as: 'bids' });
BidRecord.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
BidRecord.belongsTo(User, { foreignKey: 'userId', as: 'user' });

Auction.belongsTo(User, { foreignKey: 'highestBidderId', as: 'highestBidder' });
Order.belongsTo(Auction, { foreignKey: 'auctionId', as: 'auction' });
Order.belongsTo(User, { foreignKey: 'buyerId', as: 'buyer' });
Order.belongsTo(AuctionItem, { foreignKey: 'itemId', as: 'item' });

module.exports = {
    sequelize,
    User,
    AuctionItem,
    Auction,
    BidRecord,
    Order
};
