const { createServer } = require('./src/server');
const { logger } = require('./src/lib/logger');

createServer().catch((error) => {
    logger.error({ error }, 'failed to start backend');
    process.exit(1);
});
