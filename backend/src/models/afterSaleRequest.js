const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AfterSaleRequest', {
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    buyerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    type: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'refund'
    },
    reason: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    },
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'pending'
    },
    resolution: {
        type: DataTypes.TEXT,
        allowNull: true
    }
});
