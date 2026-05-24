const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AuctionItem', {
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    imageUrl: {
        type: DataTypes.STRING,
        allowNull: true
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true
    }
});
