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

    await addColumnIfMissing(queryInterface, 'Auctions', 'liveRoomId', {
        type: DataTypes.STRING,
        allowNull: true
    });

    await addColumnIfMissing(queryInterface, 'Auctions', 'liveRoomTitle', {
        type: DataTypes.STRING,
        allowNull: true
    });

    await addColumnIfMissing(queryInterface, 'Auctions', 'lotOrder', {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
    });

    await queryInterface.sequelize.query(`
        UPDATE ${quoteTable('Auctions')}
        SET
            ${quoteIdentifier('liveRoomId')} = COALESCE(${quoteIdentifier('liveRoomId')}, 'room-' || ${quoteIdentifier('sellerId')}),
            ${quoteIdentifier('liveRoomTitle')} = COALESCE(${quoteIdentifier('liveRoomTitle')}, ${quoteIdentifier('title')}),
            ${quoteIdentifier('lotOrder')} = COALESCE(${quoteIdentifier('lotOrder')}, ${quoteIdentifier('id')})
    `);

    const dialect = queryInterface.sequelize.getDialect();
    if (dialect !== 'sqlite') {
        await queryInterface.changeColumn('Auctions', 'liveRoomId', {
            type: DataTypes.STRING,
            allowNull: false
        });
        await queryInterface.changeColumn('Auctions', 'liveRoomTitle', {
            type: DataTypes.STRING,
            allowNull: false
        });
    }
}

module.exports = { up };
