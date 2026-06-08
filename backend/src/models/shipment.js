const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('Shipment', {
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true
    },
    courierCompany: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    trackingNo: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'pending'
    },
    shippedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    deliveredAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
});
