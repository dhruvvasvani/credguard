const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadConfig } = require('../config/env');

const validEnv = () => ({
    NODE_ENV: 'test',
    JWT_SECRET: 'a'.repeat(32),
    DB_HOST: 'localhost',
    DB_USER: 'test',
    DB_NAME: 'credguard_test',
    FRONTEND_URL: 'http://localhost:5000'
});

test('configuration loads validated values and defaults', () => {
    const config = loadConfig(validEnv());

    assert.equal(config.port, 5000);
    assert.equal(config.dbPort, 3306);
    assert.equal(config.jwtExpiresIn, '15m');
    assert.equal(config.jwtExpiresInMs, 15 * 60 * 1000);
    assert.equal(config.jwtIssuer, 'credguard-api');
    assert.equal(config.jwtAudience, 'credguard-web');
    assert.equal(config.isProduction, false);
});

test('JWT cookie lifetime can be derived from configured token lifetime', () => {
    const config = loadConfig({ ...validEnv(), JWT_EXPIRES_IN: '15m' });

    assert.equal(config.jwtExpiresInMs, 15 * 60 * 1000);
    assert.equal(config.refreshTokenExpiresIn, '30d');
    assert.equal(config.refreshTokenExpiresInMs, 30 * 24 * 60 * 60 * 1000);
});

test('configuration rejects missing or weak JWT secrets', () => {
    const missingSecret = validEnv();
    delete missingSecret.JWT_SECRET;
    assert.throws(() => loadConfig(missingSecret), /JWT_SECRET/);

    assert.throws(
        () => loadConfig({ ...validEnv(), JWT_SECRET: 'short' }),
        /at least 32 bytes/
    );
});

test('configuration rejects invalid ports, database names, and frontend URLs', () => {
    assert.throws(
        () => loadConfig({ ...validEnv(), PORT: '70000' }),
        /PORT must be an integer/
    );
    assert.throws(
        () => loadConfig({ ...validEnv(), DB_NAME: 'name`with`quotes' }),
        /DB_NAME may contain only/
    );
    assert.throws(
        () => loadConfig({ ...validEnv(), FRONTEND_URL: 'http://localhost:5000/app' }),
        /FRONTEND_URL must be a valid/
    );
});

test('production configuration requires a database password', () => {
    assert.throws(
        () => loadConfig({ ...validEnv(), NODE_ENV: 'production' }),
        /DB_PASSWORD is required/
    );
});

test('configuration prevents access tokens longer than 15 minutes', () => {
    assert.throws(
        () => loadConfig({ ...validEnv(), JWT_EXPIRES_IN: '30d' }),
        /must be 15m or less/
    );
});
