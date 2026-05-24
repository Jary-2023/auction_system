const { DataTypes } = require('sequelize');
const { PAYMENT_STATUS } = require('../constants');

module.exports = (sequelize) => sequelize.define('Order', {
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true
    },
    itemId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    buyerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    finalPrice: {
        type: DataTypes.FLOAT,
        allowNull: false
    },
    paymentStatus: {
        type: DataTypes.ENUM(...Object.values(PAYMENT_STATUS)),
        allowNull: false,
        defaultValue: PAYMENT_STATUS.PENDING
    }
});
