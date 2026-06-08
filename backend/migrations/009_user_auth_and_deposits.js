async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;

    await addColumnIfMissing(queryInterface, 'Users', 'passwordHash', {
        type: DataTypes.STRING,
        allowNull: true
    });

    await addColumnIfMissing(queryInterface, 'Users', 'accountStatus', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'ACTIVE'
    });

    await addColumnIfMissing(queryInterface, 'Users', 'bidDepositBalance', {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    });

    await addColumnIfMissing(queryInterface, 'Users', 'sellerDepositPaid', {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    });

    await addColumnIfMissing(queryInterface, 'Users', 'sellerDepositAmount', {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0
    });

    await addColumnIfMissing(queryInterface, 'Users', 'sellerApplicationStatus', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'NONE'
    });

    await addColumnIfMissing(queryInterface, 'Users', 'sellerApplicationPayload', {
        type: DataTypes.TEXT,
        allowNull: true
    });

    await queryInterface.sequelize.query(`
        UPDATE "Users"
        SET "accountStatus" = COALESCE("accountStatus", 'ACTIVE'),
            "bidDepositBalance" = COALESCE("bidDepositBalance", 0),
            "sellerDepositPaid" = COALESCE("sellerDepositPaid", false),
            "sellerDepositAmount" = COALESCE("sellerDepositAmount", 0),
            "sellerApplicationStatus" = COALESCE("sellerApplicationStatus", 'NONE')
    `);
}

module.exports = { up };
