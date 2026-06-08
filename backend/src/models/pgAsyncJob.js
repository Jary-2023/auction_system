const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('PgAsyncJob', {
    queueName: {
        type: DataTypes.STRING(120),
        allowNull: false
    },
    partitionKey: {
        type: DataTypes.STRING(120),
        allowNull: true
    },
    partitionSlot: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    dedupeKey: {
        type: DataTypes.STRING(191),
        allowNull: true
    },
    jobType: {
        type: DataTypes.STRING(160),
        allowNull: false
    },
    payload: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: {}
    },
    status: {
        type: DataTypes.STRING(32),
        allowNull: false,
        defaultValue: 'queued'
    },
    attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    maxAttempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 5
    },
    nextVisibleAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
    },
    lockedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    lockedBy: {
        type: DataTypes.STRING(120),
        allowNull: true
    },
    processedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    lastError: {
        type: DataTypes.TEXT,
        allowNull: true
    }
});
