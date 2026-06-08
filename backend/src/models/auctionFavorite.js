const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AuctionFavorite', {
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['auctionId', 'userId']
        }
    ]
});
