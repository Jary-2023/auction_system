async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;

    await addColumnIfMissing(queryInterface, 'Auctions', 'durationMinutes', {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 30
    });

    await queryInterface.sequelize.query(`
        UPDATE "Auctions"
        SET "durationMinutes" = COALESCE("durationMinutes", 30)
    `);
}

module.exports = { up };
