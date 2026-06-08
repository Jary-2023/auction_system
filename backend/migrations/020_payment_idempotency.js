async function addColumnIfMissing(queryInterface, tableName, columnName, definition) {
    const table = await queryInterface.describeTable(tableName);
    if (!table[columnName]) {
        await queryInterface.addColumn(tableName, columnName, definition);
    }
}

async function addIndexIfMissing(queryInterface, tableName, fields, options) {
    const indexes = await queryInterface.showIndex(tableName);
    if (!indexes.some((item) => item.name === options.name)) {
        await queryInterface.addIndex(tableName, fields, options);
    }
}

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

module.exports = {
    up: async ({ context: queryInterface, Sequelize }) => {
        await createTableIfMissing(queryInterface, 'PaymentRequestTokens', {
            id: {
                type: Sequelize.INTEGER,
                autoIncrement: true,
                primaryKey: true
            },
            businessType: {
                type: Sequelize.STRING,
                allowNull: false
            },
            businessKey: {
                type: Sequelize.STRING,
                allowNull: false,
                unique: true
            },
            token: {
                type: Sequelize.STRING,
                allowNull: false,
                unique: true
            },
            userId: {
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
                defaultValue: 'PENDING'
            },
            version: {
                type: Sequelize.INTEGER,
                allowNull: false,
                defaultValue: 0
            },
            requestPayload: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            responsePayload: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            providerStatus: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'NOT_PAID'
            },
            lastCheckedAt: {
                type: Sequelize.DATE,
                allowNull: true
            },
            processedAt: {
                type: Sequelize.DATE,
                allowNull: true
            },
            expiresAt: {
                type: Sequelize.DATE,
                allowNull: true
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

        await addIndexIfMissing(queryInterface, 'PaymentRequestTokens', ['businessType', 'businessKey'], {
            unique: true,
            name: 'payment_request_tokens_business_unique'
        });

        await addColumnIfMissing(queryInterface, 'DepositLedgers', 'businessKey', {
            type: Sequelize.STRING,
            allowNull: true
        });
        await addIndexIfMissing(queryInterface, 'DepositLedgers', ['businessKey'], {
            unique: true,
            name: 'deposit_ledgers_business_key_unique'
        });

        await addColumnIfMissing(queryInterface, 'WalletLedgers', 'businessKey', {
            type: Sequelize.STRING,
            allowNull: true
        });
        await addIndexIfMissing(queryInterface, 'WalletLedgers', ['businessKey'], {
            unique: true,
            name: 'wallet_ledgers_business_key_unique'
        });
    }
};
