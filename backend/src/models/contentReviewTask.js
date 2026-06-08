const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('ContentReviewTask', {
    entityType: {
        type: DataTypes.STRING,
        allowNull: false
    },
    entityId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    reviewType: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'manual'
    },
    status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'pending'
    },
    comment: {
        type: DataTypes.TEXT,
        allowNull: true
    }
});
