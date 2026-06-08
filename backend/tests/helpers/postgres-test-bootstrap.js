const path = require('path');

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

    const { runMigrations } = require(path.resolve(__dirname, '../../scripts/migrate-core'));
    const { sequelize } = require(path.resolve(__dirname, '../../src/models'));
    const { assertCriticalSchema } = require(path.resolve(__dirname, '../../src/services/schemaIntegrityService'));

    await runMigrations({ allowSyncFallback: true });
    await assertCriticalSchema(sequelize);
    return { sequelize };
}

module.exports = {
    loadPostgresTestEnv,
    preparePostgresTestDatabase
};
