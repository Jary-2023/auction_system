const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('PaymentOrder', {
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    buyerId: {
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
        defaultValue: 'pending'
    },
    paymentChannel: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'mock_gateway'
    },
    externalPaymentNo: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    paidAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
});
