const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('UploadedImage', {
    storageKey: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    originalFileName: {
        type: DataTypes.STRING,
        allowNull: false
    },
    contentType: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'image/png'
    },
    sizeBytes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    data: {
        type: DataTypes.BLOB('long'),
        allowNull: false
    }
});

