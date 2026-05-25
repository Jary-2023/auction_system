async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;

    await addColumnIfMissing(queryInterface, 'Auctions', 'autoStartNextLotEnabled', {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    });

    await addColumnIfMissing(queryInterface, 'Auctions', 'autoStartNextLotDelaySeconds', {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 5
    });
}

module.exports = { up };
