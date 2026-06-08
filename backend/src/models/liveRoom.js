const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('LiveRoom', {
    sellerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    roomKey: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    title: {
        type: DataTypes.STRING,
        allowNull: false
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    },
    coverImageUrl: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    welcomeMessage: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    ruleSummary: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    },
    depositRule: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    shareTitle: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    scheduledStartTime: {
        type: DataTypes.DATE,
        allowNull: true
    },
    scheduledEndTime: {
        type: DataTypes.DATE,
        allowNull: true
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
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'UPCOMING'
    }
});
