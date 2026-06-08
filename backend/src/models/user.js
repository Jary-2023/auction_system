const { DataTypes } = require('sequelize');
const { USER_ROLES, USER_ACCOUNT_STATUS } = require('../constants');

module.exports = (sequelize) => sequelize.define('User', {
    username: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    passwordHash: {
        type: DataTypes.STRING,
        allowNull: true
    },
    displayName: {
        type: DataTypes.STRING,
        allowNull: false
    },
    avatarUrl: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    phone: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    role: {
        type: DataTypes.ENUM(USER_ROLES.USER, USER_ROLES.MERCHANT_ADMIN, USER_ROLES.PLATFORM_ADMIN),
        allowNull: false,
        defaultValue: USER_ROLES.USER
    },
    accountStatus: {
        type: DataTypes.ENUM(...Object.values(USER_ACCOUNT_STATUS)),
        allowNull: false,
        defaultValue: USER_ACCOUNT_STATUS.ACTIVE
    },
    bidDepositBalance: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    bidDepositFrozenAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    sellerDepositPaid: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    sellerDepositAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    sellerApplicationStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'NONE'
    },
    sellerApplicationPayload: {
        type: DataTypes.TEXT,
        allowNull: true
    }
});
