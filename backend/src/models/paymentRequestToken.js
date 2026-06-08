const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('PaymentRequestToken', {
    businessType: {
        type: DataTypes.STRING,
        allowNull: false
    },
    businessKey: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    token: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    amount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'PENDING'
    },
    version: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    requestPayload: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    responsePayload: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    providerStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'NOT_PAID'
    },
    lastCheckedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    processedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    expiresAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['businessType', 'businessKey']
        },
        {
            fields: ['status']
        }
    ]
});
