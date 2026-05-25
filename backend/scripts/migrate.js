const { runMigrations } = require('./migrate-core');
const { logger } = require('../src/lib/logger');

runMigrations()
    .then(() => {
        logger.info('migrations completed');
        process.exit(0);
    })
    .catch((error) => {
        logger.error({ error }, 'migrations failed');
        process.exit(1);
    });
