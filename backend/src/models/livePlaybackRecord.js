const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('LivePlaybackRecord', {
    liveRoomId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    streamSessionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    sellerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    title: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    playbackUrl: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    recordingUrl: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    durationSeconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    startedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    endedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'READY'
    }
});
