const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AuctionComment', {
    auctionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    content: {
        type: DataTypes.TEXT,
        allowNull: false
    }
});
