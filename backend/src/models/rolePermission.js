const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('RolePermission', {
    roleId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    permissionId: {
        type: DataTypes.INTEGER,
        allowNull: false
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ['roleId', 'permissionId']
        }
    ]
});
