const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('LiveStreamSession', {
    liveRoomId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    sellerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    protocol: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'RTMP'
    },
    ingestUrl: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    playbackUrl: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    streamKeyMasked: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    authToken: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    streamName: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    resolution: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: '1280x720'
    },
    videoBitrateKbps: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 2500
    },
    audioBitrateKbps: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 128
    },
    frameRate: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 30
    },
    reconnectPolicy: {
        type: DataTypes.JSONB || DataTypes.JSON,
        allowNull: false,
        defaultValue: {
            maxRetries: 6,
            backoffMs: 1500
        }
    },
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'IDLE'
    },
    startedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    endedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    lastHeartbeatAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    provider: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'internal-config'
    }
});
