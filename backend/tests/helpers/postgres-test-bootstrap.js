const path = require('path');
const { Client } = require('pg');

function clearModule(modulePath) {
    try {
        delete require.cache[require.resolve(modulePath)];
    } catch (_error) {
        // ignore cache miss
    }
}

function buildIsolatedDatabaseUrl() {
    const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgres://postgres:1@127.0.0.1:5432/auction_system_test';
    const url = new URL(baseUrl);
    const baseDatabaseName = url.pathname.replace(/^\//, '') || 'auction_system_test';
    url.pathname = `/${baseDatabaseName}_p${process.pid}`;
    return url.toString();
}

function buildAdminConnectionString(connectionString) {
    const url = new URL(connectionString);
    url.pathname = '/postgres';
    return url.toString();
}

function parseDatabaseName(connectionString) {
    const url = new URL(connectionString);
    return url.pathname.replace(/^\//, '');
}

async function recreateDatabase(connectionString) {
    const databaseName = parseDatabaseName(connectionString);
    const adminClient = new Client({
        connectionString: buildAdminConnectionString(connectionString)
    });

    await adminClient.connect();
    try {
        await adminClient.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
        await adminClient.query(`CREATE DATABASE "${databaseName}"`);
    } finally {
        await adminClient.end().catch(() => {});
    }
}

function loadPostgresTestEnv() {
    const isolatedDatabaseUrl = process.env.POSTGRES_TEST_DATABASE_URL_ISOLATED || buildIsolatedDatabaseUrl();
    process.env.POSTGRES_TEST_DATABASE_URL_ISOLATED = isolatedDatabaseUrl;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_DIALECT = 'postgres';
    process.env.DATABASE_URL = isolatedDatabaseUrl;
    process.env.DATABASE_WRITE_URL = process.env.DATABASE_URL;
    process.env.DATABASE_READ_URL = process.env.DATABASE_URL;
    process.env.DB_SYNC_MODE = process.env.DB_SYNC_MODE || 'alter';
    process.env.REDIS_URL = process.env.REDIS_URL || '';
    process.env.REDIS_READ_URL = process.env.REDIS_READ_URL || '';
    process.env.REDIS_WRITE_URL = process.env.REDIS_WRITE_URL || '';
    process.env.REDIS_PUBSUB_URL = process.env.REDIS_PUBSUB_URL || '';
    process.env.SQLITE_STORAGE = process.env.SQLITE_STORAGE || './data/auction-test-codex.sqlite';
}

async function preparePostgresTestDatabase() {
    loadPostgresTestEnv();
    await recreateDatabase(process.env.DATABASE_URL);

    const migrateCorePath = path.resolve(__dirname, '../../scripts/migrate-core');
    const modelsPath = path.resolve(__dirname, '../../src/models');
    const databasePath = path.resolve(__dirname, '../../src/config/database');
    const schemaIntegrityPath = path.resolve(__dirname, '../../src/services/schemaIntegrityService');
    const paymentIdempotencyPath = path.resolve(__dirname, '../../src/services/paymentIdempotencyService');
    const accountServicePath = path.resolve(__dirname, '../../src/services/accountService');
    const orderServicePath = path.resolve(__dirname, '../../src/services/orderService');
    const bidServicePath = path.resolve(__dirname, '../../src/services/bidService');
    const bidDepositHoldServicePath = path.resolve(__dirname, '../../src/services/bidDepositHoldService');
    const auctionRealtimeStorePath = path.resolve(__dirname, '../../src/services/auctionRealtimeStore');
    const auctionServicePath = path.resolve(__dirname, '../../src/services/auctionService');
    const realtimeSyncServicePath = path.resolve(__dirname, '../../src/services/realtimeSyncService');

    clearModule(modelsPath);
    clearModule(databasePath);
    clearModule(schemaIntegrityPath);
    clearModule(migrateCorePath);
    clearModule(paymentIdempotencyPath);
    clearModule(accountServicePath);
    clearModule(orderServicePath);
    clearModule(bidServicePath);
    clearModule(bidDepositHoldServicePath);
    clearModule(auctionRealtimeStorePath);
    clearModule(auctionServicePath);
    clearModule(realtimeSyncServicePath);

    // Re-assert postgres env after clearing modules because env.js reload may reapply .env.test.local values.
    loadPostgresTestEnv();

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
