async function createTableIfMissing(queryInterface, tableName, definition) {
    const tables = await queryInterface.showAllTables();
    const normalized = new Set(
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

    if (!normalized.has(String(tableName).toLowerCase())) {
        await queryInterface.createTable(tableName, definition);
    }
}

async function addIndexIfMissing(queryInterface, tableName, fields, options) {
    const indexes = await queryInterface.showIndex(tableName);
    if (!indexes.some((item) => item.name === options.name)) {
        await queryInterface.addIndex(tableName, fields, options);
    }
}

module.exports = {
    up: async ({ context: queryInterface, Sequelize }) => {
        await createTableIfMissing(queryInterface, 'PlatformAccounts', {
            id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
            accountKey: { type: Sequelize.STRING, allowNull: false, unique: true },
            accountType: { type: Sequelize.STRING, allowNull: false },
            currency: { type: Sequelize.STRING, allowNull: false, defaultValue: 'CNY' },
            balance: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            status: { type: Sequelize.STRING, allowNull: false, defaultValue: 'ACTIVE' },
            createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
            updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
        });

        await createTableIfMissing(queryInterface, 'AccountLedgers', {
            id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
            accountId: { type: Sequelize.INTEGER, allowNull: false },
            orderId: { type: Sequelize.INTEGER, allowNull: true },
            userId: { type: Sequelize.INTEGER, allowNull: true },
            businessKey: { type: Sequelize.STRING, allowNull: false, unique: true },
            type: { type: Sequelize.STRING, allowNull: false },
            direction: { type: Sequelize.STRING, allowNull: false },
            amount: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            balanceAfter: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            note: { type: Sequelize.STRING, allowNull: false, defaultValue: '' },
            createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
            updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
        });

        await createTableIfMissing(queryInterface, 'EscrowOrders', {
            id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
            orderId: { type: Sequelize.INTEGER, allowNull: false, unique: true },
            auctionId: { type: Sequelize.INTEGER, allowNull: false },
            itemId: { type: Sequelize.INTEGER, allowNull: false },
            buyerId: { type: Sequelize.INTEGER, allowNull: false },
            sellerId: { type: Sequelize.INTEGER, allowNull: true },
            finalPrice: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            buyerDepositAmount: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            sellerDepositAmount: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            paidAmount: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            escrowAmount: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            platformPenaltyAmount: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
            paymentStatus: { type: Sequelize.STRING, allowNull: false, defaultValue: 'PENDING' },
            shippingStatus: { type: Sequelize.STRING, allowNull: false, defaultValue: 'PENDING' },
            escrowStatus: { type: Sequelize.STRING, allowNull: false, defaultValue: 'PENDING_PAYMENT' },
            depositStatus: { type: Sequelize.STRING, allowNull: false, defaultValue: 'FROZEN' },
            settlementStatus: { type: Sequelize.STRING, allowNull: false, defaultValue: 'PENDING' },
            paymentDeadlineAt: { type: Sequelize.DATE, allowNull: true },
            shippingDeadlineAt: { type: Sequelize.DATE, allowNull: true },
            paidAt: { type: Sequelize.DATE, allowNull: true },
            escrowHeldAt: { type: Sequelize.DATE, allowNull: true },
            releasedAt: { type: Sequelize.DATE, allowNull: true },
            refundedAt: { type: Sequelize.DATE, allowNull: true },
            cancelledAt: { type: Sequelize.DATE, allowNull: true },
            remark: { type: Sequelize.STRING, allowNull: false, defaultValue: '' },
            createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
            updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
        });

        await addIndexIfMissing(queryInterface, 'AccountLedgers', ['accountId', 'createdAt'], {
            name: 'account_ledgers_account_created_at'
        });
        await addIndexIfMissing(queryInterface, 'AccountLedgers', ['orderId'], {
            name: 'account_ledgers_order_id'
        });
        await addIndexIfMissing(queryInterface, 'EscrowOrders', ['escrowStatus'], {
            name: 'escrow_orders_escrow_status'
        });
        await addIndexIfMissing(queryInterface, 'EscrowOrders', ['paymentStatus', 'paymentDeadlineAt'], {
            name: 'escrow_orders_payment_deadline'
        });
        await addIndexIfMissing(queryInterface, 'EscrowOrders', ['shippingStatus', 'shippingDeadlineAt'], {
            name: 'escrow_orders_shipping_deadline'
        });
    }
};
