const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');

function main() {
    if (env.databaseUrl) {
        console.error('Refusing to reset because DATABASE_URL is configured. This script only resets local SQLite.');
        process.exit(1);
    }

    const sqlitePath = path.resolve(__dirname, '..', env.sqliteStorage);
    if (!fs.existsSync(sqlitePath)) {
        console.log(`SQLite file not found: ${sqlitePath}`);
        return;
    }

    try {
        fs.unlinkSync(sqlitePath);
        console.log(`Removed local SQLite database: ${sqlitePath}`);
    } catch (error) {
        if (error.code === 'EBUSY') {
            console.error('SQLite database is busy. Stop the local backend process first, then run npm run reset:db again.');
            process.exit(1);
        }
        throw error;
    }
}

main();
