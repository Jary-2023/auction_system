const { DataTypes } = require('sequelize');
const { DEFAULT_CATEGORY } = require('../utils/category');

module.exports = (sequelize) => sequelize.define('AuctionItem', {
    sellerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    category: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: DEFAULT_CATEGORY
    },
    imageUrl: {
        type: DataTypes.STRING,
        allowNull: true
    },
    imageUrls: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: []
    },
    source: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    era: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    specification: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    inventory: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
    },
    reviewStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'draft'
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true
    }
});
