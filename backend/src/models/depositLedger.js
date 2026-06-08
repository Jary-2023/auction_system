const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('DepositLedger', {
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    type: {
        type: DataTypes.STRING,
        allowNull: false
    },
    businessKey: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true
    },
    amount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    balanceAfter: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    note: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    }
});
