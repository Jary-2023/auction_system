const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('SellerDepositHold', {
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    sellerId: {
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
        defaultValue: 'FROZEN'
    },
    releasedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    forfeitedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    reason: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['auctionId', 'sellerId']
        },
        {
            fields: ['status']
        }
    ]
});
