const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AuditLog', {
    actorUserId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    action: {
        type: DataTypes.STRING,
        allowNull: false
    },
    targetType: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    targetId: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    },
    detail: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '{}'
    }
});
