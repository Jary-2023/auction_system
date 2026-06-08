async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up({ context: queryInterface, Sequelize }) {
    await addColumnIfMissing(queryInterface, 'Users', 'avatarUrl', {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: ''
    });

    await addColumnIfMissing(queryInterface, 'Users', 'phone', {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: ''
    });
}

module.exports = { up };
