const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const envNames = [
    'NODE_ENV',
    'JWT_SECRET',
    'JWT_ISSUER',
    'JWT_AUDIENCE',
    'JWT_EXPIRES_IN',
    'DB_HOST',
    'DB_USER',
    'DB_NAME',
    'DB_PASSWORD',
    'FRONTEND_URL'
];
const originalEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'jwt-test-secret-that-is-at-least-32-bytes';
process.env.JWT_ISSUER = 'credguard-test-api';
process.env.JWT_AUDIENCE = 'credguard-test-web';
process.env.JWT_EXPIRES_IN = '15m';
process.env.DB_HOST = 'localhost';
process.env.DB_USER = 'test';
process.env.DB_NAME = 'credguard_test';
process.env.DB_PASSWORD = '';
process.env.FRONTEND_URL = 'http://localhost:5000';

const jwt = require('jsonwebtoken');
const { getConfig } = require('../config/env');
const { signAccessToken, verifyAccessToken } = require('../utils/jwt');
const config = getConfig();

after(() => {
    envNames.forEach((name) => {
        if (originalEnv[name] === undefined) {
            delete process.env[name];
        } else {
            process.env[name] = originalEnv[name];
        }
    });
});

test('access tokens are signed with HS256 and contain the configured issuer and audience', () => {
    const token = signAccessToken(42);
    const verified = verifyAccessToken(token);

    assert.equal(jwt.decode(token, { complete: true }).header.alg, 'HS256');
    assert.equal(verified.id, 42);
    assert.equal(verified.iss, config.jwtIssuer);
    assert.equal(verified.aud, config.jwtAudience);
});

test('access token verification rejects a different algorithm, issuer, or audience', () => {
    const wrongAlgorithm = jwt.sign(
        { id: 42 },
        config.jwtSecret,
        {
            algorithm: 'HS384',
            issuer: config.jwtIssuer,
            audience: config.jwtAudience
        }
    );
    const wrongIssuer = jwt.sign(
        { id: 42 },
        config.jwtSecret,
        {
            algorithm: 'HS256',
            issuer: 'unexpected-issuer',
            audience: config.jwtAudience
        }
    );
    const wrongAudience = jwt.sign(
        { id: 42 },
        config.jwtSecret,
        {
            algorithm: 'HS256',
            issuer: config.jwtIssuer,
            audience: 'unexpected-audience'
        }
    );

    assert.throws(() => verifyAccessToken(wrongAlgorithm), /invalid algorithm/i);
    assert.throws(() => verifyAccessToken(wrongIssuer), /issuer/i);
    assert.throws(() => verifyAccessToken(wrongAudience), /audience/i);
});
