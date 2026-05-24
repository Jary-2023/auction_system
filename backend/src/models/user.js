const { DataTypes } = require('sequelize');
const { USER_ROLES } = require('../constants');

module.exports = (sequelize) => sequelize.define('User', {
    username: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    displayName: {
        type: DataTypes.STRING,
        allowNull: false
    },
    role: {
        type: DataTypes.ENUM(USER_ROLES.ADMIN, USER_ROLES.USER),
        allowNull: false,
        defaultValue: USER_ROLES.USER
    }
});
