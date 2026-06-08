const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('WalletLedger', {
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    paymentOrderId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    businessKey: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true
    },
    type: {
        type: DataTypes.STRING,
        allowNull: false
    },
    amount: {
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
