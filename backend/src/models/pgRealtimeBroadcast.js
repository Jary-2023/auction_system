const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('PgRealtimeBroadcast', {
    topic: {
        type: DataTypes.STRING(120),
        allowNull: false
    },
    eventName: {
        type: DataTypes.STRING(120),
        allowNull: false
    },
    roomName: {
        type: DataTypes.STRING(191),
        allowNull: true
    },
    targetUserId: {
        type: DataTypes.BIGINT,
        allowNull: true
    },
    originNodeId: {
        type: DataTypes.STRING(120),
        allowNull: false
    },
    payload: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: {}
    }
}, {
    updatedAt: false
});
