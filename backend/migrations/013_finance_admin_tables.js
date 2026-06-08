async function up({ context, Sequelize }) {
    const { DataTypes } = Sequelize;

    await context.createTable('WithdrawRequests', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
        bankAccountName: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        bankAccountNo: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        reviewedBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
        reviewNote: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
    });

    await context.createTable('SettlementStatements', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        sellerId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        orderId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Orders', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        grossAmount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        serviceFee: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        netAmount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
}

module.exports = { up };
