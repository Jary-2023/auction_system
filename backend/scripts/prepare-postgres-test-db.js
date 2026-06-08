const { Client } = require('pg');

function parseDatabaseName(connectionString) {
    const url = new URL(connectionString);
    return url.pathname.replace(/^\//, '');
}

function buildAdminConnectionString(connectionString) {
    const url = new URL(connectionString);
    url.pathname = '/postgres';
    return url.toString();
}

async function main() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
        throw new Error('DATABASE_URL is required for postgres test preparation');
    }

    const databaseName = parseDatabaseName(connectionString);
    if (!databaseName || databaseName === 'postgres') {
        throw new Error('Refusing to prepare postgres test DB without a dedicated database name');
    }

    const adminClient = new Client({
        connectionString: buildAdminConnectionString(connectionString)
    });

    await adminClient.connect();
    try {
        await adminClient.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
        await adminClient.query(`CREATE DATABASE "${databaseName}"`);
        console.log(`prepared postgres test database: ${databaseName}`);
    } finally {
        await adminClient.end().catch(() => {});
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
