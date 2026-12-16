const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const configEnv = {
    NODE_ENV: process.env.NODE_ENV,
    JWT_SECRET: process.env.JWT_SECRET,
    DB_HOST: process.env.DB_HOST,
    DB_USER: process.env.DB_USER,
    DB_NAME: process.env.DB_NAME,
    DB_PASSWORD: process.env.DB_PASSWORD,
    FRONTEND_URL: process.env.FRONTEND_URL
};
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'csrf-test-secret-with-at-least-32-bytes';
process.env.DB_HOST = 'localhost';
process.env.DB_USER = 'test';
process.env.DB_NAME = 'credguard_test';
process.env.DB_PASSWORD = '';
process.env.FRONTEND_URL = 'http://localhost:5000';

const {
    createCsrfToken,
    csrfProtection,
    isValidCsrfToken
} = require('../middleware/csrfMiddleware');

after(() => {
    Object.keys(configEnv).forEach((name) => {
        if (configEnv[name] === undefined) {
            delete process.env[name];
        } else {
            process.env[name] = configEnv[name];
        }
    });
});

test('CSRF token is signed and validated', () => {
    const token = createCsrfToken();
    const signatureStart = 65;
    const replacement = token[signatureStart] === '0' ? '1' : '0';

    assert.equal(isValidCsrfToken(token), true);
    assert.equal(
        isValidCsrfToken(`${token.slice(0, signatureStart)}${replacement}${token.slice(signatureStart + 1)}`),
        false
    );
    assert.equal(isValidCsrfToken('invalid'), false);
});

test('state-changing requests reject missing CSRF tokens', () => {
    let statusCode;
    let responseBody;
    const req = {
        method: 'POST',
        cookies: {},
        get: () => undefined
    };
    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(body) {
            responseBody = body;
            return this;
        }
    };

    csrfProtection(req, res, () => assert.fail('Expected CSRF validation to reject the request'));

    assert.equal(statusCode, 403);
    assert.equal(responseBody.message, 'Invalid or missing CSRF token');
});

test('state-changing requests reject a token that does not match the cookie', () => {
    const token = createCsrfToken();
    let statusCode;
    const req = {
        method: 'DELETE',
        cookies: { csrfToken: token },
        get: () => `${token}invalid`
    };
    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json() {
            return this;
        }
    };

    csrfProtection(req, res, () => assert.fail('Expected CSRF validation to reject the request'));

    assert.equal(statusCode, 403);
});

test('state-changing requests accept a matching signed CSRF token', () => {
    const token = createCsrfToken();
    let passed = false;
    const req = {
        method: 'PUT',
        cookies: { csrfToken: token },
        get: (name) => name === 'X-CSRF-Token' ? token : undefined
    };
    const res = {
        status() {
            assert.fail('Expected CSRF validation to pass');
        },
        json() {
            assert.fail('Expected CSRF validation to pass');
        }
    };

    csrfProtection(req, res, () => {
        passed = true;
    });

    assert.equal(passed, true);
});
