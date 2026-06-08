async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;

    await addColumnIfMissing(queryInterface, 'AuctionItems', 'category', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: '未分类'
    });
}

module.exports = { up };
