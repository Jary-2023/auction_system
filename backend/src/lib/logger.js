const pino = require('pino');
const env = require('../config/env');

const logger = pino({
    level: env.isProduction ? 'info' : 'debug',
    base: {
        service: 'auction-backend',
        env: env.nodeEnv
    },
    timestamp: pino.stdTimeFunctions.isoTime
});

module.exports = { logger };
