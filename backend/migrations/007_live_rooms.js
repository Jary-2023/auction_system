async function up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;

    await queryInterface.createTable('LiveRooms', {
        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
            allowNull: false
        },
        sellerId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: 'Users',
                key: 'id'
            },
            onDelete: 'RESTRICT',
            onUpdate: 'CASCADE'
        },
        roomKey: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true
        },
        title: {
            type: DataTypes.STRING,
            allowNull: false
        },
        description: {
            type: DataTypes.TEXT,
            allowNull: false,
            defaultValue: ''
        },
        coverImageUrl: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: ''
        },
        scheduledStartTime: {
            type: DataTypes.DATE,
            allowNull: true
        },
        scheduledEndTime: {
            type: DataTypes.DATE,
            allowNull: true
        },
        autoStartNextLotEnabled: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        autoStartNextLotDelaySeconds: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 5
        },
        status: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: 'UPCOMING'
        },
        createdAt: {
            type: DataTypes.DATE,
            allowNull: false
        },
        updatedAt: {
            type: DataTypes.DATE,
            allowNull: false
        }
    });
}

module.exports = { up };
