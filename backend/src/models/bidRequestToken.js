const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('BidRequestToken', {
    businessKey: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    idempotencyKey: {
        type: DataTypes.STRING,
        allowNull: false
    },
    status: {
        type: DataTypes.ENUM('PROCESSING', 'SUCCESS', 'FAILED'),
        allowNull: false,
        defaultValue: 'PROCESSING'
    },
    requestPayload: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    responsePayload: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    errorMessage: {
        type: DataTypes.STRING,
        allowNull: true
    },
    processedAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['auctionId', 'userId', 'idempotencyKey']
        }
    ]
});
