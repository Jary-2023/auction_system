const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AuctionAssistantMessage', {
    sessionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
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
    role: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'system'
    },
    messageType: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'summary'
    },
    content: {
        type: DataTypes.TEXT,
        allowNull: false
    },
    metadata: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: {}
    }
});
