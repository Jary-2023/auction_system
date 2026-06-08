'use strict';

async function createPgAsyncJobTable(context, Sequelize) {
    const dialect = context.sequelize.getDialect();
    if (dialect !== 'postgres') {
        return;
    }

    await context.createTable('PgAsyncJobs', {
        id: {
            type: Sequelize.BIGINT,
            primaryKey: true,
            autoIncrement: true
        },
        queueName: {
            type: Sequelize.STRING(120),
            allowNull: false
        },
        partitionKey: {
            type: Sequelize.STRING(120),
            allowNull: true
        },
        partitionSlot: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0
        },
        dedupeKey: {
            type: Sequelize.STRING(191),
            allowNull: true
        },
        jobType: {
            type: Sequelize.STRING(160),
            allowNull: false
        },
        payload: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: {}
        },
        status: {
            type: Sequelize.STRING(32),
            allowNull: false,
            defaultValue: 'queued'
        },
        attempts: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0
        },
        maxAttempts: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 5
        },
        nextVisibleAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
        },
        lockedAt: {
            type: Sequelize.DATE,
            allowNull: true
        },
        lockedBy: {
            type: Sequelize.STRING(120),
            allowNull: true
        },
        processedAt: {
            type: Sequelize.DATE,
            allowNull: true
        },
        lastError: {
            type: Sequelize.TEXT,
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

    await context.addIndex('PgAsyncJobs', ['queueName', 'status', 'partitionSlot', 'nextVisibleAt'], {
        name: 'pg_async_jobs_claim_idx'
    });
    await context.addIndex('PgAsyncJobs', ['queueName', 'dedupeKey'], {
        unique: true,
        where: {
            status: ['queued', 'processing', 'processed']
        },
        name: 'pg_async_jobs_queue_dedupe_idx'
    });
}

async function createPgRealtimeBroadcastTable(context, Sequelize) {
    const dialect = context.sequelize.getDialect();
    if (dialect !== 'postgres') {
        return;
    }

    await context.createTable('PgRealtimeBroadcasts', {
        id: {
            type: Sequelize.BIGINT,
            primaryKey: true,
            autoIncrement: true
        },
        topic: {
            type: Sequelize.STRING(120),
            allowNull: false
        },
        eventName: {
            type: Sequelize.STRING(120),
            allowNull: false
        },
        roomName: {
            type: Sequelize.STRING(191),
            allowNull: true
        },
        targetUserId: {
            type: Sequelize.BIGINT,
            allowNull: true
        },
        originNodeId: {
            type: Sequelize.STRING(120),
            allowNull: false
        },
        payload: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: {}
        },
        createdAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
        }
    });

    await context.addIndex('PgRealtimeBroadcasts', ['topic', 'createdAt'], {
        name: 'pg_realtime_broadcasts_topic_idx'
    });
}

module.exports = {
    async up({ context, Sequelize }) {
        await createPgAsyncJobTable(context, Sequelize);
        await createPgRealtimeBroadcastTable(context, Sequelize);
    }
};
