module.exports = {
    up: async ({ context: queryInterface, Sequelize }) => {
        await queryInterface.createTable('CacheInvalidationEvents', {
            id: {
                type: Sequelize.INTEGER,
                autoIncrement: true,
                primaryKey: true
            },
            eventType: {
                type: Sequelize.STRING,
                allowNull: false
            },
            aggregateType: {
                type: Sequelize.STRING,
                allowNull: false
            },
            aggregateId: {
                type: Sequelize.STRING,
                allowNull: false
            },
            payload: {
                type: Sequelize.TEXT,
                allowNull: true
            },
            status: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: 'PENDING'
            },
            attempts: {
                type: Sequelize.INTEGER,
                allowNull: false,
                defaultValue: 0
            },
            availableAt: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            },
            processedAt: {
                type: Sequelize.DATE,
                allowNull: true
            },
            lastError: {
                type: Sequelize.STRING,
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

        await queryInterface.addIndex('CacheInvalidationEvents', ['status', 'availableAt'], {
            name: 'cache_invalidation_events_status_available_at_idx'
        });

        await queryInterface.addIndex('CacheInvalidationEvents', ['aggregateType', 'aggregateId'], {
            name: 'cache_invalidation_events_aggregate_idx'
        });
    },
    down: async ({ context: queryInterface }) => {
        await queryInterface.dropTable('CacheInvalidationEvents');
    }
};
