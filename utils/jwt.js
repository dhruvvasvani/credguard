const jwt = require('jsonwebtoken');
const { getConfig } = require('../config/env');

const config = getConfig();

const signAccessToken = (userId) => jwt.sign(
    { id: userId },
    config.jwtSecret,
    {
        algorithm: 'HS256',
        audience: config.jwtAudience,
        expiresIn: config.jwtExpiresIn,
        issuer: config.jwtIssuer
    }
);

const verifyAccessToken = (token) => jwt.verify(
    token,
    config.jwtSecret,
    {
        algorithms: ['HS256'],
        audience: config.jwtAudience,
        issuer: config.jwtIssuer
    }
);

module.exports = { signAccessToken, verifyAccessToken };
