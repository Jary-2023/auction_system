const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AuctionReminder', {
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    enabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['auctionId', 'userId']
        }
    ]
});
