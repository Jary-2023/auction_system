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
        await createTableIfMissing(queryInterface, 'SellerDepositHolds', {
            id: {
                type: Sequelize.INTEGER,
                autoIncrement: true,
                primaryKey: true
            },
            auctionId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            orderId: {
                type: Sequelize.INTEGER,
                allowNull: true
            },
            sellerId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            amount: {
                type: Sequelize.FLOAT,
                allowNull: false,
                defaultValue: 0
            },
            status: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'FROZEN'
            },
            releasedAt: {
                type: Sequelize.DATE,
                allowNull: true
            },
            forfeitedAt: {
                type: Sequelize.DATE,
                allowNull: true
            },
            reason: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: ''
            },
            createdAt: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            updatedAt: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            }
        });

        await addIndexIfMissing(queryInterface, 'SellerDepositHolds', ['auctionId', 'sellerId'], {
            unique: true,
            name: 'seller_deposit_holds_auction_seller_unique'
        });

        await addIndexIfMissing(queryInterface, 'SellerDepositHolds', ['status'], {
            name: 'seller_deposit_holds_status'
        });
    }
};
