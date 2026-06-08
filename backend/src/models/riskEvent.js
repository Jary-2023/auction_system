const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('RiskEvent', {
    userId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    category: {
        type: DataTypes.STRING,
        allowNull: false
    },
    level: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'medium'
    },
    detail: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    }
});
