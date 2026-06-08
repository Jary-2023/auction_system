const path = require('path');

function clearModule(modulePath) {
    try {
        delete require.cache[require.resolve(modulePath)];
    } catch (_error) {
        // ignore cache miss
    }
}

function loadPostgresTestEnv() {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_DIALECT = 'postgres';
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:1@127.0.0.1:5432/auction_system_test';
    process.env.DB_SYNC_MODE = process.env.DB_SYNC_MODE || 'alter';
    process.env.REDIS_URL = process.env.REDIS_URL || '';
    process.env.REDIS_READ_URL = process.env.REDIS_READ_URL || '';
    process.env.REDIS_WRITE_URL = process.env.REDIS_WRITE_URL || '';
    process.env.REDIS_PUBSUB_URL = process.env.REDIS_PUBSUB_URL || '';
}

async function preparePostgresTestDatabase() {
    loadPostgresTestEnv();

    const migrateCorePath = path.resolve(__dirname, '../../scripts/migrate-core');
    const modelsPath = path.resolve(__dirname, '../../src/models');
    const databasePath = path.resolve(__dirname, '../../src/config/database');
    const schemaIntegrityPath = path.resolve(__dirname, '../../src/services/schemaIntegrityService');

    clearModule(modelsPath);
    clearModule(databasePath);
    clearModule(schemaIntegrityPath);
    clearModule(migrateCorePath);

    const { runMigrations } = require(migrateCorePath);
    const { sequelize } = require(modelsPath);
    const { assertCriticalSchema } = require(schemaIntegrityPath);

    await runMigrations({ allowSyncFallback: true });
    await assertCriticalSchema(sequelize);
    return { sequelize };
}

module.exports = {
    loadPostgresTestEnv,
    preparePostgresTestDatabase
};
