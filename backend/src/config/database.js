const path = require('path');
const { Sequelize } = require('sequelize');
const env = require('./env');

function isAllowedTestDatabaseUrl(databaseUrl) {
    if (!databaseUrl) {
        return false;
    }

    try {
        const url = new URL(databaseUrl);
        const databaseName = (url.pathname || '').replace(/^\//, '');
        return /(^|_)test($|_)/i.test(databaseName);
    } catch (_error) {
        return false;
    }
}

function createSequelize() {
    const preferPostgres = env.databaseDialect === 'postgres' || Boolean(env.databaseUrl);
    const isUnsafeTestDatabase = env.isTest && Boolean(env.databaseUrl) && !isAllowedTestDatabaseUrl(env.databaseUrl);

    if (isUnsafeTestDatabase) {
        throw new Error('Refusing to run test environment against DATABASE_URL. Configure test to use isolated SQLite or a dedicated test database.');
    }

    if (preferPostgres) {
        if (!env.databaseUrl) {
            throw new Error('DATABASE_URL is required when DATABASE_DIALECT=postgres');
        }

        return new Sequelize(env.databaseUrl, {
            logging: false,
            dialect: 'postgres',
            protocol: 'postgres'
        });
    }

    return new Sequelize({
        dialect: 'sqlite',
        storage: path.resolve(__dirname, '..', '..', env.sqliteStorage),
        logging: false
    });
}

module.exports = createSequelize();
