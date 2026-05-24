const fs = require('fs');
const path = require('path');
const http = require('http');
const env = require('./config/env');
const { sequelize } = require('./models');
const { CacheService } = require('./services/cacheService');
const { AuctionRealtimeStore } = require('./services/auctionRealtimeStore');
const { AuctionService } = require('./services/auctionService');
const { BidService } = require('./services/bidService');
const { createApp } = require('./app');
const { createRealtime } = require('./realtime');

async function createServer() {
    ensureSqliteFolder();
    await sequelize.sync({ alter: true });

    const cacheService = new CacheService();
    await cacheService.connect();

    const realtimeStore = new AuctionRealtimeStore(cacheService);
    const auctionService = new AuctionService(realtimeStore);
    const bidService = new BidService(realtimeStore, auctionService, cacheService);

    const services = {
        cacheService,
        realtimeStore,
        auctionService,
        bidService,
        realtime: null
    };

    const app = createApp(services);
    const server = http.createServer(app);
    const realtime = createRealtime(server, { auctionService, bidService });
    services.realtime = realtime;

    await auctionService.bootstrapSchedules();

    server.listen(env.port, () => {
        console.log(`Backend running at http://localhost:${env.port}`);
    });

    return { app, server, services };
}

function ensureSqliteFolder() {
    const absolutePath = path.resolve(__dirname, '..', env.sqliteStorage);
    const folder = path.dirname(absolutePath);
    if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
    }
}

module.exports = { createServer };
