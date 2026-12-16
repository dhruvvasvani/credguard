const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { getConfig } = require('../config/env');
const { signAccessToken } = require('../utils/jwt');
const { validationResult } = require('express-validator');
const config = getConfig();

const hashRefreshToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const setAuthCookies = (res, accessToken, refreshToken) => {
    res.cookie('token', accessToken, {
        maxAge: config.jwtExpiresInMs,
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/'
    });
    res.cookie('refreshToken', refreshToken, {
        maxAge: config.refreshTokenExpiresInMs,
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/api/auth'
    });
};

const clearAuthCookies = (res) => {
    res.clearCookie('token', {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/'
    });
    res.clearCookie('refreshToken', {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/api/auth'
    });
};

const sendTokenResponse = async (user, statusCode, res, message) => {
    const token = signAccessToken(user.id);
    const refreshToken = crypto.randomBytes(32).toString('base64url');
    const familyId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + config.refreshTokenExpiresInMs);

    await db.execute(
        'INSERT INTO refresh_tokens (token_hash, family_id, user_id, expires_at) VALUES (?, ?, ?, ?)',
        [hashRefreshToken(refreshToken), familyId, user.id, expiresAt]
    );

    setAuthCookies(res, token, refreshToken);
    res.status(statusCode).json({
        message,
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone
        }
    });
};

/**
 * @desc    Register a new user
 * @route   POST /api/auth/register
 * @access  Public
 */
const registerUser = async (req, res, next) => {
    try {
        // Validate inputs
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { name, email, phone, password, country, state, city, pincode } = req.body;

        // Check if user already exists (by email or phone)
        const [existingUsers] = await db.execute(
            'SELECT email, phone FROM users WHERE email = ? OR phone = ?',
            [email, phone]
        );
        
        if (existingUsers.length > 0) {
            const existing = existingUsers[0];
            if (existing.email === email) {
                res.status(400);
                throw new Error('User already exists with this email');
            }
            if (existing.phone === phone) {
                res.status(400);
                throw new Error('User already exists with this phone number');
            }
        }

        // Hash password (salt rounds >= 12)
        const salt = await bcrypt.genSalt(12);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Insert new user
        const [result] = await db.execute(
            'INSERT INTO users (name, email, phone, password, country, state, city, pincode) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [name, email, phone, hashedPassword, country || null, state || null, city || null, pincode || null]
        );

        const newUserId = result.insertId;

        await sendTokenResponse(
            { id: newUserId, name, email, phone },
            201,
            res,
            'User registered successfully'
        );
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Authenticate user & get token (login via email OR phone)
 * @route   POST /api/auth/login
 * @access  Public
 */
const loginUser = async (req, res, next) => {
    try {
        // Validate inputs
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { identifier, password } = req.body;

        // Find user by email OR phone
        const [users] = await db.execute(
            'SELECT * FROM users WHERE email = ? OR phone = ? OR phone LIKE ?',
            [identifier, identifier, `%${identifier}`]
        );
        
        if (users.length === 0) {
            if (req.loginFailed) req.loginFailed();
            res.status(401);
            throw new Error('Invalid email or password');
        }

        const user = users[0];

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);

        if (isMatch) {
            if (req.loginSucceeded) req.loginSucceeded();
            await sendTokenResponse(user, 200, res, 'Login successful');
        } else {
            if (req.loginFailed) req.loginFailed();
            res.status(401);
            throw new Error('Invalid email or password');
        }
    } catch (error) {
        next(error);
    }
};

/**
 * @desc    Logout user & clear cookie
 * @route   POST /api/auth/logout
 * @access  Public
 */
const refreshAccessToken = async (req, res, next) => {
    const rawRefreshToken = req.cookies && req.cookies.refreshToken;
    if (!rawRefreshToken) {
        clearAuthCookies(res);
        return res.status(401).json({ message: 'Not authorized, refresh token missing' });
    }

    let connection;
    let transactionStarted = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [tokens] = await connection.execute(
            'SELECT id, family_id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ? FOR UPDATE',
            [hashRefreshToken(rawRefreshToken)]
        );

        if (tokens.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            clearAuthCookies(res);
            return res.status(401).json({ message: 'Not authorized, refresh token invalid' });
        }

        const refreshRecord = tokens[0];
        if (refreshRecord.revoked_at) {
            await connection.execute(
                'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE family_id = ? AND revoked_at IS NULL',
                [refreshRecord.family_id]
            );
            await connection.commit();
            transactionStarted = false;
            clearAuthCookies(res);
            return res.status(401).json({ message: 'Session revoked; please log in again' });
        }

        const expiresAt = new Date(refreshRecord.expires_at).getTime();
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
            await connection.execute(
                'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?',
                [refreshRecord.id]
            );
            await connection.commit();
            transactionStarted = false;
            clearAuthCookies(res);
            return res.status(401).json({ message: 'Refresh token expired; please log in again' });
        }

        const [users] = await connection.execute(
            'SELECT id, name, email, phone FROM users WHERE id = ?',
            [refreshRecord.user_id]
        );
        if (users.length === 0) {
            await connection.execute(
                'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE family_id = ? AND revoked_at IS NULL',
                [refreshRecord.family_id]
            );
            await connection.commit();
            transactionStarted = false;
            clearAuthCookies(res);
            return res.status(401).json({ message: 'Not authorized, user not found' });
        }

        const nextRefreshToken = crypto.randomBytes(32).toString('base64url');
        const accessToken = signAccessToken(refreshRecord.user_id);
        await connection.execute(
            'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?',
            [refreshRecord.id]
        );
        await connection.execute(
            'INSERT INTO refresh_tokens (token_hash, family_id, user_id, expires_at) VALUES (?, ?, ?, ?)',
            [
                hashRefreshToken(nextRefreshToken),
                refreshRecord.family_id,
                refreshRecord.user_id,
                new Date(Date.now() + config.refreshTokenExpiresInMs)
            ]
        );
        await connection.commit();
        transactionStarted = false;

        setAuthCookies(res, accessToken, nextRefreshToken);
        return res.json({ message: 'Session refreshed', user: users[0] });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                return next(rollbackError);
            }
        }
        return next(error);
    } finally {
        if (connection) {
            connection.release();
        }
    }
};

const logoutUser = async (req, res, next) => {
    try {
        const rawRefreshToken = req.cookies && req.cookies.refreshToken;
        if (rawRefreshToken) {
            await db.execute(
                'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ? AND revoked_at IS NULL',
                [hashRefreshToken(rawRefreshToken)]
            );
        }

        clearAuthCookies(res);
    } catch (error) {
        return next(error);
    }
    res.clearCookie('csrfToken', {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/'
    });
    res.json({ message: 'User logged out successfully' });
};

module.exports = {
    registerUser,
    loginUser,
    logoutUser,
    refreshAccessToken
};
