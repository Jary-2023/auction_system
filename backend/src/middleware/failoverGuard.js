const env = require('../config/env');
const { HttpError } = require('../utils/httpError');

function createFailoverGuard(options = {}) {
    const {
        scope = 'write_operation',
        message = 'temporary database switch in progress, please retry shortly',
        code = 'DB_FAILOVER_IN_PROGRESS'
    } = options;

    return (req, _res, next) => {
        if (!env.databaseFailoverInProgress && !env.databaseDegradedMode) {
            next();
            return;
        }

        next(new HttpError(503, message, code, {
            scope,
            degradedMode: env.databaseDegradedMode,
            failoverInProgress: env.databaseFailoverInProgress,
            requestId: req.requestId || null
        }));
    };
}

module.exports = { createFailoverGuard };
