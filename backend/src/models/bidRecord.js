const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('BidRecord', {
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    bidPrice: {
        type: DataTypes.FLOAT,
        allowNull: false
    },
    idempotencyKey: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    }
});
