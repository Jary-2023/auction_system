class HttpError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code || 'UNKNOWN_ERROR';
    }
}

module.exports = { HttpError };
