async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function up({ context, Sequelize }) {
    const { DataTypes } = Sequelize;

    await addColumnIfMissing(context, 'LiveRooms', 'welcomeMessage', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    });
    await addColumnIfMissing(context, 'LiveRooms', 'ruleSummary', {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: ''
    });
    await addColumnIfMissing(context, 'LiveRooms', 'depositRule', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    });
    await addColumnIfMissing(context, 'LiveRooms', 'shareTitle', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    });
    await addColumnIfMissing(context, 'AuctionItems', 'source', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    });
    await addColumnIfMissing(context, 'AuctionItems', 'era', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    });
    await addColumnIfMissing(context, 'AuctionItems', 'specification', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ''
    });
    await addColumnIfMissing(context, 'AuctionItems', 'inventory', {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
    });
    await addColumnIfMissing(context, 'AuctionItems', 'reviewStatus', {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'draft'
    });
}

module.exports = { up };
