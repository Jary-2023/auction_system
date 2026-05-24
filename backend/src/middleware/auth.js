const { USER_ROLES } = require('../constants');
const { authenticateToken } = require('../services/authService');
const { HttpError } = require('../utils/httpError');

function requireAuth(req, _res, next) {
    try {
        const header = req.headers.authorization || '';
        const token = header.startsWith('Bearer ') ? header.slice(7) : null;
        req.user = authenticateToken(token);
        next();
    } catch (error) {
        next(error);
    }
}

function requireAdmin(req, _res, next) {
    if (!req.user || req.user.role !== USER_ROLES.ADMIN) {
        next(new HttpError(403, 'admin role required', 'ADMIN_REQUIRED'));
        return;
    }
    next();
}

module.exports = {
    requireAuth,
    requireAdmin
};
