async function createTableIfMissing(queryInterface, tableName, attributes) {
    const table = await queryInterface.describeTable(tableName).catch(() => null);
    if (!table) {
        await queryInterface.createTable(tableName, attributes);
    }
}

module.exports = {
    async up({ context: queryInterface, Sequelize }) {
        await createTableIfMissing(queryInterface, 'AuctionAssistantSessions', {
            id: {
                type: Sequelize.INTEGER,
                primaryKey: true,
                autoIncrement: true,
                allowNull: false
            },
            liveRoomId: {
                type: Sequelize.STRING,
                allowNull: false
            },
            auctionId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            sellerId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            title: {
                type: Sequelize.STRING,
                allowNull: false
            },
            status: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'ACTIVE'
            },
            summary: {
                type: Sequelize.TEXT,
                allowNull: false,
                defaultValue: ''
            },
            summaryBullets: {
                type: Sequelize.JSON,
                allowNull: false,
                defaultValue: []
            },
            startedAt: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            endedAt: {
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

        await createTableIfMissing(queryInterface, 'AuctionAssistantMessages', {
            id: {
                type: Sequelize.INTEGER,
                primaryKey: true,
                autoIncrement: true,
                allowNull: false
            },
            sessionId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            liveRoomId: {
                type: Sequelize.STRING,
                allowNull: false
            },
            auctionId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            sellerId: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            role: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'system'
            },
            messageType: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'summary'
            },
            content: {
                type: Sequelize.TEXT,
                allowNull: false
            },
            metadata: {
                type: Sequelize.JSON,
                allowNull: false,
                defaultValue: {}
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

        await queryInterface.addIndex('AuctionAssistantSessions', ['liveRoomId', 'auctionId'], {
            unique: true,
            name: 'auction_assistant_sessions_live_room_auction_unique'
        }).catch(() => {});
        await queryInterface.addIndex('AuctionAssistantMessages', ['sessionId', 'createdAt'], {
            name: 'auction_assistant_messages_session_created_at_idx'
        }).catch(() => {});
    }
};
