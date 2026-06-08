const fs = require('fs');
const path = require('path');
const { sequelize } = require('../src/models');

const MIGRATION_TABLE = 'schema_migrations';

async function ensureMigrationTable() {
    const dialect = sequelize.getDialect();
    if (dialect === 'sqlite') {
        await sequelize.query(`
            CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
                name TEXT PRIMARY KEY,
                executed_at TEXT NOT NULL
            )
        `);
        return;
    }

    await sequelize.query(`
        CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
            name VARCHAR(255) PRIMARY KEY,
            executed_at TIMESTAMP NOT NULL
        )
    `);
}

async function getExecutedMigrations() {
    const [rows] = await sequelize.query(`SELECT name FROM ${MIGRATION_TABLE}`);
    return new Set(rows.map((row) => row.name));
}

async function recordMigration(name) {
    await sequelize.query(
        `INSERT INTO ${MIGRATION_TABLE} (name, executed_at) VALUES (?, ?)`,
        {
            replacements: [name, new Date().toISOString()]
        }
    );
}

function getMigrationFiles() {
    const migrationsDir = path.resolve(__dirname, '..', 'migrations');
    if (!fs.existsSync(migrationsDir)) {
        return [];
    }

    return fs.readdirSync(migrationsDir)
        .filter((name) => name.endsWith('.js'))
        .sort()
        .map((name) => ({
            name,
            fullPath: path.join(migrationsDir, name)
        }));
}

async function runMigrations(options = {}) {
    const { allowSyncFallback = false } = options;
    const files = getMigrationFiles();

    if (!files.length && allowSyncFallback) {
        await sequelize.sync();
        return;
    }

    await ensureMigrationTable();
    const executed = await getExecutedMigrations();

    for (const file of files) {
        if (executed.has(file.name)) {
            continue;
        }

        // eslint-disable-next-line global-require, import/no-dynamic-require
        const migration = require(file.fullPath);
        if (typeof migration.up !== 'function') {
            throw new Error(`Migration ${file.name} does not export an up() function`);
        }

        const queryInterface = sequelize.getQueryInterface();
        const sequelizeLib = sequelize.constructor;
        const maybePromise = migration.up.length <= 1
            ? migration.up({ context: queryInterface, Sequelize: sequelizeLib })
            : migration.up(queryInterface, sequelizeLib);
        await maybePromise;
        await recordMigration(file.name);
    }
}

module.exports = {
    runMigrations
};
