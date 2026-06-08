const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('MerchantProfile', {
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true
    },
    storeName: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    companyName: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    contactName: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    contactPhone: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    avatarUrl: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    licenseNumber: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    reviewStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'pending'
    }
});
