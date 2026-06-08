module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('UploadedImages', {
            id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                autoIncrement: true,
                primaryKey: true
            },
            storageKey: {
                type: Sequelize.STRING,
                allowNull: false,
                unique: true
            },
            originalFileName: {
                type: Sequelize.STRING,
                allowNull: false
            },
            contentType: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'image/png'
            },
            sizeBytes: {
                type: Sequelize.INTEGER,
                allowNull: false,
                defaultValue: 0
            },
            data: {
                type: Sequelize.BLOB('long'),
                allowNull: false
            },
            createdAt: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            updatedAt: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            }
        });
    }
};

