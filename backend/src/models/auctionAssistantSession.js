const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AuctionAssistantSession', {
    liveRoomId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    auctionId: {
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
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'ACTIVE'
    },
    summary: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    },
    summaryBullets: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: []
    },
    startedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
    },
    endedAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
});
