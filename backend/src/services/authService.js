const crypto = require('crypto');
const env = require('../config/env');
const { USER_ROLES, USER_ACCOUNT_STATUS } = require('../constants');
const { User } = require('../models');
const { signToken, verifyToken } = require('../utils/token');
const { HttpError } = require('../utils/httpError');
const { serializeUserAccount } = require('./accountService');

function hashPassword(password) {
    return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function buildSessionPayload(user) {
    return {
        id: user.id,
        username: user.username,
        role: user.role
    };
}

async function register({ username, password, displayName }) {
    const normalizedUsername = String(username || '').trim();
    const normalizedPassword = String(password || '');
    const normalizedDisplayName = String(displayName || normalizedUsername).trim();

    if (!normalizedUsername) {
        throw new HttpError(400, 'username is required', 'INVALID_REGISTER');
    }
    if (normalizedPassword.length < 6) {
        throw new HttpError(400, 'password must be at least 6 characters', 'INVALID_REGISTER');
    }

    const existingUser = await User.findOne({ where: { username: normalizedUsername } });
    if (existingUser) {
        throw new HttpError(409, 'username already exists', 'USERNAME_EXISTS');
    }

    const user = await User.create({
        username: normalizedUsername,
        passwordHash: hashPassword(normalizedPassword),
        displayName: normalizedDisplayName || normalizedUsername,
        role: USER_ROLES.USER,
        accountStatus: USER_ACCOUNT_STATUS.ACTIVE
    });

    const payload = buildSessionPayload(user);

    return {
        token: signToken(payload, env.jwtSecret),
        user: payload,
        account: serializeUserAccount(user)
    };
}

async function login({ username, password }) {
    const normalizedUsername = String(username || '').trim();
    const normalizedPassword = String(password || '');

    if (!normalizedUsername || !normalizedPassword) {
        throw new HttpError(400, 'username and password are required', 'INVALID_LOGIN');
    }

    const user = await User.findOne({ where: { username: normalizedUsername } });
    if (!user || !user.passwordHash || user.passwordHash !== hashPassword(normalizedPassword)) {
        throw new HttpError(401, 'invalid username or password', 'INVALID_LOGIN');
    }

    if (user.accountStatus !== USER_ACCOUNT_STATUS.ACTIVE) {
        throw new HttpError(403, 'account is not active', 'ACCOUNT_NOT_ACTIVE');
    }

    const payload = buildSessionPayload(user);

    return {
        token: signToken(payload, env.jwtSecret),
        user: payload,
        account: serializeUserAccount(user)
    };
}

function authenticateToken(rawToken) {
    const payload = verifyToken(rawToken, env.jwtSecret);
    if (!payload) {
        throw new HttpError(401, 'invalid token', 'INVALID_TOKEN');
    }
    return payload;
}

async function resolveAuthenticatedUser(rawToken) {
    const payload = authenticateToken(rawToken);
    const user = await User.findByPk(payload.id);

    if (!user) {
        throw new HttpError(401, 'session is stale, please login again', 'STALE_SESSION');
    }

    return {
        id: user.id,
        username: user.username,
        role: user.role,
        displayName: user.displayName,
        accountStatus: user.accountStatus,
        bidDepositBalance: Number(user.bidDepositBalance || 0),
        sellerDepositPaid: Boolean(user.sellerDepositPaid),
        sellerDepositAmount: Number(user.sellerDepositAmount || 0),
        sellerApplicationStatus: user.sellerApplicationStatus || 'NONE'
    };
}

module.exports = {
    register,
    login,
    authenticateToken,
    resolveAuthenticatedUser,
    hashPassword
};
