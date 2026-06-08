module.exports = {
    up: async ({ context: queryInterface, Sequelize }) => {
        await queryInterface.createTable('BidRequestTokens', {
            id: {
                type: Sequelize.INTEGER,
                autoIncrement: true,
                primaryKey: true
            },
            businessKey: {
                type: Sequelize.STRING,
                allowNull: false,
                unique: true
            },
            auctionId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            userId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            idempotencyKey: {
                type: Sequelize.STRING,
                allowNull: false
            },
            status: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'PROCESSING'
            },
            requestPayload: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            responsePayload: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            errorMessage: {
                type: Sequelize.STRING,
                allowNull: true
            },
            processedAt: {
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

        await queryInterface.addIndex('BidRequestTokens', ['auctionId', 'userId', 'idempotencyKey'], {
            unique: true,
            name: 'bid_request_tokens_auction_user_token_unique'
        });
    },
    down: async ({ context: queryInterface }) => {
        await queryInterface.dropTable('BidRequestTokens');
    }
};
