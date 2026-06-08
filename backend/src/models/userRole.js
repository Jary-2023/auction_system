const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('UserRole', {
    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    roleId: {
        type: DataTypes.INTEGER,
        allowNull: false
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['userId', 'roleId']
        }
    ]
});
