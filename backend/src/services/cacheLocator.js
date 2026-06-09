let cacheServiceRef = null;

function setCacheService(cacheService) {
    cacheServiceRef = cacheService || null;
}

function getCacheService() {
    return cacheServiceRef;
}

module.exports = {
    setCacheService,
    getCacheService
};
