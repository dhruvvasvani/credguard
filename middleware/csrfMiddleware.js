const crypto = require('crypto');
const { getConfig } = require('../config/env');
const config = getConfig();

const csrfCookieOptions = () => ({
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
    path: '/',
    maxAge: 15 * 60 * 1000
});

const createCsrfToken = () => {
    const nonce = crypto.randomBytes(32).toString('hex');
    const signature = crypto.createHmac('sha256', config.jwtSecret).update(nonce).digest('hex');
    return `${nonce}.${signature}`;
};

const isValidCsrfToken = (token) => {
    if (typeof token !== 'string') {
        return false;
    }

    const parts = token.split('.');
    if (
        parts.length !== 2 ||
        !/^[a-f0-9]{64}$/.test(parts[0]) ||
        !/^[a-f0-9]{64}$/.test(parts[1])
    ) {
        return false;
    }
    const [nonce, signature] = parts;

    const expectedSignature = crypto.createHmac('sha256', config.jwtSecret).update(nonce).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));
};

const issueCsrfToken = (req, res, next) => {
    try {
        const existingToken = req.cookies && req.cookies.csrfToken;
        const csrfToken = isValidCsrfToken(existingToken) ? existingToken : createCsrfToken();

        res.cookie('csrfToken', csrfToken, csrfCookieOptions());
        res.set('Cache-Control', 'no-store');
        res.json({ csrfToken });
    } catch (error) {
        next(error);
    }
};

const csrfProtection = (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        return next();
    }

    const cookieToken = req.cookies && req.cookies.csrfToken;
    const requestToken = req.get('X-CSRF-Token');
    if (
        typeof cookieToken === 'string' &&
        typeof requestToken === 'string' &&
        cookieToken.length === requestToken.length &&
        crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(requestToken)) &&
        isValidCsrfToken(cookieToken)
    ) {
        return next();
    }

    return res.status(403).json({ message: 'Invalid or missing CSRF token' });
};

module.exports = {
    csrfCookieOptions,
    csrfProtection,
    createCsrfToken,
    issueCsrfToken,
    isValidCsrfToken
};
