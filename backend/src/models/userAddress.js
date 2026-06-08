const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('UserAddress', {
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    receiverName: {
        type: DataTypes.STRING,
        allowNull: false
    },
    receiverPhone: {
        type: DataTypes.STRING,
        allowNull: false
    },
    province: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    city: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    district: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    detailAddress: {
        type: DataTypes.STRING,
        allowNull: false
    },
    isDefault: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    }
});
