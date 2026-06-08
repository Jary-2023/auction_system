const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('WithdrawRequest', {
    userId: {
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
    bankAccountName: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    bankAccountNo: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    reviewedBy: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    reviewNote: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    }
});
