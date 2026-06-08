const { DEFAULT_CATEGORY } = require('../src/utils/category');

async function up({ context: queryInterface }) {
    const { queryGenerator } = queryInterface;
    const auctionItemsTable = queryGenerator.quoteTable('AuctionItems');
    const categoryColumn = queryGenerator.quoteIdentifier('category');

    await queryInterface.sequelize.query(`
        UPDATE ${auctionItemsTable}
        SET ${categoryColumn} = ?
        WHERE ${categoryColumn} IS NULL
           OR TRIM(${categoryColumn}) = ''
    `, {
        replacements: [DEFAULT_CATEGORY]
    });
}

module.exports = { up };
