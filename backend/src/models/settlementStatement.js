const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('SettlementStatement', {
    sellerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    businessKey: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true
    },
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    grossAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    serviceFee: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    netAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'pending'
    }
});
