async function listTables(queryInterface) {
    const tables = await queryInterface.showAllTables();
    return new Set(
        tables.map((entry) => {
            if (typeof entry === 'string') {
                return entry.toLowerCase();
            }
            if (entry && typeof entry === 'object' && entry.tableName) {
                return String(entry.tableName).toLowerCase();
            }
            return String(entry).toLowerCase();
        })
    );
}

async function assertTable(queryInterface, tableName) {
    const tables = await listTables(queryInterface);
    if (!tables.has(String(tableName).toLowerCase())) {
        throw new Error(`Critical schema missing table: ${tableName}`);
    }
}

async function assertColumn(queryInterface, tableName, columnName) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        throw new Error(`Critical schema missing column: ${tableName}.${columnName}`);
    }
}

async function assertCriticalSchema(sequelize) {
    const queryInterface = sequelize.getQueryInterface();

    await assertTable(queryInterface, 'PaymentRequestTokens');
    await assertTable(queryInterface, 'BidDepositHolds');
    await assertTable(queryInterface, 'DepositLedgers');
    await assertTable(queryInterface, 'WalletLedgers');
    await assertTable(queryInterface, 'Users');

    await assertColumn(queryInterface, 'PaymentRequestTokens', 'businessType');
    await assertColumn(queryInterface, 'PaymentRequestTokens', 'businessKey');
    await assertColumn(queryInterface, 'PaymentRequestTokens', 'token');
    await assertColumn(queryInterface, 'PaymentRequestTokens', 'status');
    await assertColumn(queryInterface, 'BidDepositHolds', 'auctionId');
    await assertColumn(queryInterface, 'BidDepositHolds', 'userId');
    await assertColumn(queryInterface, 'BidDepositHolds', 'status');
    await assertColumn(queryInterface, 'DepositLedgers', 'businessKey');
    await assertColumn(queryInterface, 'WalletLedgers', 'businessKey');
    await assertColumn(queryInterface, 'Users', 'bidDepositFrozenAmount');
}

module.exports = {
    assertCriticalSchema
};
