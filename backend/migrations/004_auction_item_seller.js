async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;
    const { queryGenerator } = queryInterface;
    const quoteTable = (tableName) => queryGenerator.quoteTable(tableName);
    const quoteIdentifier = (identifier) => queryGenerator.quoteIdentifier(identifier);

    await addColumnIfMissing(queryInterface, 'AuctionItems', 'sellerId', {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
            model: 'Users',
            key: 'id'
        },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE'
    });

    await queryInterface.sequelize.query(`
        UPDATE ${quoteTable('AuctionItems')}
        SET ${quoteIdentifier('sellerId')} = (
            SELECT ${quoteTable('Auctions')}.${quoteIdentifier('sellerId')}
            FROM ${quoteTable('Auctions')}
            WHERE ${quoteTable('Auctions')}.${quoteIdentifier('itemId')} = ${quoteTable('AuctionItems')}.${quoteIdentifier('id')}
            ORDER BY ${quoteTable('Auctions')}.${quoteIdentifier('id')} ASC
            LIMIT 1
        )
        WHERE ${quoteIdentifier('sellerId')} IS NULL
    `);
}

module.exports = { up };
