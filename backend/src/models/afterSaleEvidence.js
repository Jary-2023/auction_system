const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define('AfterSaleEvidence', {
    afterSaleRequestId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    fileUrl: {
        type: DataTypes.STRING,
        allowNull: false
    },
    fileType: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'image'
    }
});
