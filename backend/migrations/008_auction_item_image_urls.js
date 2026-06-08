async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;
    const { queryGenerator } = queryInterface;
    const auctionItemsTable = queryGenerator.quoteTable('AuctionItems');
    const imageUrlColumn = queryGenerator.quoteIdentifier('imageUrl');
    const imageUrlsColumn = queryGenerator.quoteIdentifier('imageUrls');
    const dialect = queryInterface.sequelize.getDialect();

    await addColumnIfMissing(queryInterface, 'AuctionItems', 'imageUrls', {
        type: dialect === 'postgres' ? DataTypes.JSONB : DataTypes.JSON,
        allowNull: false,
        defaultValue: []
    });

    if (dialect === 'postgres') {
        await queryInterface.sequelize.query(`
            UPDATE ${auctionItemsTable}
            SET ${imageUrlsColumn} = CASE
                WHEN ${imageUrlColumn} IS NULL OR TRIM(${imageUrlColumn}) = '' THEN '[]'::jsonb
                ELSE jsonb_build_array(${imageUrlColumn})
            END
            WHERE ${imageUrlsColumn} IS NULL
        `);
        return;
    }

    await queryInterface.sequelize.query(`
        UPDATE ${auctionItemsTable}
        SET ${imageUrlsColumn} = CASE
            WHEN ${imageUrlColumn} IS NULL OR TRIM(${imageUrlColumn}) = '' THEN '[]'
            ELSE json_array(${imageUrlColumn})
        END
        WHERE ${imageUrlsColumn} IS NULL
    `);
}

module.exports = { up };
