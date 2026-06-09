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

function buildPrimaryListOptions(overrides = {}) {
    return {
        preferPrimary: true,
        useLocalCache: false,
        ...overrides
    };
}

function buildPrimaryCounterOptions(overrides = {}) {
    return {
        preferPrimary: true,
        ...overrides
    };
}

function buildPrimaryHashOptions(overrides = {}) {
    return {
        preferPrimary: true,
        localTtlMs: 200,
        ...overrides
    };
}

module.exports = {
    buildPrimaryJsonOptions,
    buildPrimaryManagedOptions,
    buildPrimaryListOptions,
    buildPrimaryCounterOptions,
    buildPrimaryHashOptions
};
