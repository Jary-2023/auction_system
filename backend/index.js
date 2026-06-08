const { createServer } = require('./src/server');
const { logger } = require('./src/lib/logger');

let runningServer = null;

createServer().catch((error) => {
    logger.error({ error }, 'failed to start backend');
    process.exit(1);
}).then((server) => {
    runningServer = server;
});
