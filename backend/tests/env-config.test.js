const test = require('node:test');
const assert = require('node:assert/strict');

function resolveDatabaseSyncMode({ nodeEnv, databaseDialect, databaseUrl, sqliteAlterSync, dbSyncMode }) {
    if (dbSyncMode) {
        return dbSyncMode;
    }

    if (nodeEnv === 'production') {
        return 'none';
    }

    if (databaseDialect === 'sqlite' || !databaseUrl) {
        return sqliteAlterSync ? 'alter' : 'safe-sync';
    }

    return 'alter';
}

test('production defaults to none sync mode', () => {
    assert.equal(resolveDatabaseSyncMode({
        nodeEnv: 'production',
        databaseDialect: 'postgres',
        databaseUrl: 'postgres://db',
        sqliteAlterSync: false,
        dbSyncMode: ''
    }), 'none');
});

test('sqlite development defaults to safe-sync', () => {
    assert.equal(resolveDatabaseSyncMode({
        nodeEnv: 'development',
        databaseDialect: 'sqlite',
        databaseUrl: '',
        sqliteAlterSync: false,
        dbSyncMode: ''
    }), 'safe-sync');
});

test('explicit sync mode overrides defaults', () => {
    assert.equal(resolveDatabaseSyncMode({
        nodeEnv: 'production',
        databaseDialect: 'postgres',
        databaseUrl: 'postgres://db',
        sqliteAlterSync: false,
        dbSyncMode: 'alter'
    }), 'alter');
});
