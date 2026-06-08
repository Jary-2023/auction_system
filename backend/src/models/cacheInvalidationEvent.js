const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('CacheInvalidationEvent', {
    eventType: {
        type: DataTypes.STRING,
        allowNull: false
    },
    aggregateType: {
        type: DataTypes.STRING,
        allowNull: false
    },
    aggregateId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    payload: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    status: {
        type: DataTypes.ENUM('PENDING', 'PROCESSING', 'DONE', 'FAILED'),
        allowNull: false,
        defaultValue: 'PENDING'
    },
    attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    availableAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
    },
    processedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    lastError: {
        type: DataTypes.STRING,
        allowNull: true
    }
}, {
    indexes: [
        {
            fields: ['status', 'availableAt']
        },
        {
            fields: ['aggregateType', 'aggregateId']
        }
    ]
});
