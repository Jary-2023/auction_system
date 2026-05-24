const path = require('path');
const { Sequelize } = require('sequelize');
const env = require('./env');

function createSequelize() {
    if (env.databaseUrl) {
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
