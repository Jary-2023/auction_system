const path = require('path');
const { Sequelize } = require('sequelize');
const env = require('./env');

function createSequelize() {
    const preferPostgres = env.databaseDialect === 'postgres' || Boolean(env.databaseUrl);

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
