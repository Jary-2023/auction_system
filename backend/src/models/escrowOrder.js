const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('EscrowOrder', {
    orderId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true
    },
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    itemId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    buyerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    sellerId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    finalPrice: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    buyerDepositAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    sellerDepositAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    paidAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    escrowAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    platformPenaltyAmount: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    },
    paymentStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'PENDING'
    },
    shippingStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'PENDING'
    },
    escrowStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'PENDING_PAYMENT'
    },
    depositStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'FROZEN'
    },
    settlementStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'PENDING'
    },
    paymentDeadlineAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    shippingDeadlineAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    paidAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    escrowHeldAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    releasedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    refundedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    cancelledAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    remark: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    }
});
