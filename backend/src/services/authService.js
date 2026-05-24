const env = require('../config/env');
const { USER_ROLES } = require('../constants');
const { User } = require('../models');
const { signToken, verifyToken } = require('../utils/token');
const { HttpError } = require('../utils/httpError');

async function login({ username, role }) {
    if (!username) {
        throw new HttpError(400, 'username is required', 'INVALID_LOGIN');
    }

    const safeRole = role === USER_ROLES.ADMIN ? USER_ROLES.ADMIN : USER_ROLES.USER;
    const [user] = await User.findOrCreate({
        where: { username },
        defaults: {
            username,
            displayName: username,
            role: safeRole
        }
    });

    if (user.role !== safeRole) {
        user.role = safeRole;
        await user.save();
    }

    const payload = {
        id: user.id,
        username: user.username,
        role: user.role
    };

    return {
        token: signToken(payload, env.jwtSecret),
        user: payload
    };
}

function authenticateToken(rawToken) {
    const payload = verifyToken(rawToken, env.jwtSecret);
    if (!payload) {
        throw new HttpError(401, 'invalid token', 'INVALID_TOKEN');
    }
    return payload;
}

module.exports = {
    login,
    authenticateToken
};
