require('dotenv').config();

module.exports = {
    port: parseInt(process.env.PORT || '3001', 10),
    databaseUrl: process.env.DATABASE_URL || '',
    redisUrl: process.env.REDIS_URL || '',
    jwtSecret: process.env.JWT_SECRET || 'auction-master-secret',
    corsOrigin: process.env.CORS_ORIGIN || '*',
    sqliteStorage: process.env.SQLITE_STORAGE || './data/auction.sqlite'
};
