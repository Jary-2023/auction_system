const { DataTypes } = require('sequelize');
const { AUCTION_STATUS } = require('../constants');

module.exports = (sequelize) => sequelize.define('Auction', {
    liveRoomId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    liveRoomTitle: {
        type: DataTypes.STRING,
        allowNull: false
    },
    autoStartNextLotEnabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    autoStartNextLotDelaySeconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 5
    },
    lotOrder: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
    },
    itemId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    sellerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    title: {
        type: DataTypes.STRING,
        allowNull: false
    },
    startingPrice: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    incrementAmount: {
        type: DataTypes.FLOAT,
        allowNull: false
    },
    ceilingPrice: {
        type: DataTypes.FLOAT,
        allowNull: false
    },
    startTime: {
        type: DataTypes.DATE,
        allowNull: false
    },
    endTime: {
        type: DataTypes.DATE,
        allowNull: false
    },
    durationMinutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 30
    },
    extensionSeconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 10
    },
    extensionTriggerSeconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 20
    },
    status: {
        type: DataTypes.ENUM(...Object.values(AUCTION_STATUS)),
        allowNull: false,
        defaultValue: AUCTION_STATUS.DRAFT
    },
    currentPrice: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    highestBidderId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    resultMessage: {
        type: DataTypes.STRING,
        allowNull: true
    }
});
