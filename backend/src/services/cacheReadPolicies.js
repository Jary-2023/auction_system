function buildPrimaryJsonOptions(overrides = {}) {
    return {
        preferPrimary: true,
        useLocalCache: true,
        ...overrides
    };
}

function buildPrimaryManagedOptions(overrides = {}) {
    return {
        preferPrimary: true,
        useLocalCache: true,
        ...overrides
    };
}

module.exports = {
    buildPrimaryJsonOptions,
    buildPrimaryManagedOptions
};
