const dotenv = require('dotenv');

dotenv.config();

const requiredValue = (env, name) => {
    const value = env[name];
    if (typeof value !== 'string' || value.trim() === '') {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value.trim();
};

const parsePort = (value, name, fallback) => {
    const port = value === undefined || value === '' ? fallback : Number(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`${name} must be an integer between 1 and 65535`);
    }
    return port;
};

const durationToMilliseconds = (duration, name) => {
    const match = typeof duration === 'string' && /^([1-9]\d*)(ms|s|m|h|d|w|y)$/.exec(duration);
    if (!match) {
        throw new Error(`${name} must be a positive duration such as 15m or 1h`);
    }

    const units = {
        ms: 1,
        s: 1000,
        m: 60 * 1000,
        h: 60 * 60 * 1000,
        d: 24 * 60 * 60 * 1000,
        w: 7 * 24 * 60 * 60 * 1000,
        y: 365.25 * 24 * 60 * 60 * 1000
    };
    const milliseconds = Number(match[1]) * units[match[2]];
    if (!Number.isSafeInteger(milliseconds) || milliseconds > 8.64e15) {
        throw new Error(`${name} is outside the supported duration range`);
    }
    return milliseconds;
};

const loadConfig = (env) => {
    const nodeEnv = env.NODE_ENV || 'development';
    if (!['development', 'test', 'production'].includes(nodeEnv)) {
        throw new Error('NODE_ENV must be development, test, or production');
    }

    const jwtSecret = requiredValue(env, 'JWT_SECRET');
    if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
        throw new Error('JWT_SECRET must be at least 32 bytes long');
    }
    const jwtIssuer = env.JWT_ISSUER === undefined ? 'credguard-api' : requiredValue(env, 'JWT_ISSUER');
    const jwtAudience = env.JWT_AUDIENCE === undefined
        ? 'credguard-web'
        : requiredValue(env, 'JWT_AUDIENCE');

    const dbHost = requiredValue(env, 'DB_HOST');
    const dbUser = requiredValue(env, 'DB_USER');
    const dbName = requiredValue(env, 'DB_NAME');
    if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
        throw new Error('DB_NAME may contain only letters, numbers, and underscores');
    }

    if (nodeEnv === 'production' && !env.DB_PASSWORD) {
        throw new Error('DB_PASSWORD is required in production');
    }

    const jwtExpiresIn = env.JWT_EXPIRES_IN || '15m';
    const jwtExpiresInMs = durationToMilliseconds(jwtExpiresIn, 'JWT_EXPIRES_IN');
    if (jwtExpiresInMs > 15 * 60 * 1000) {
        throw new Error('JWT_EXPIRES_IN must be 15m or less; use REFRESH_TOKEN_EXPIRES_IN for longer sessions');
    }
    const refreshTokenExpiresIn = env.REFRESH_TOKEN_EXPIRES_IN || '30d';
    const refreshTokenExpiresInMs = durationToMilliseconds(
        refreshTokenExpiresIn,
        'REFRESH_TOKEN_EXPIRES_IN'
    );

    const frontendUrl = env.FRONTEND_URL || 'http://localhost:3000';
    let parsedFrontendUrl;
    try {
        parsedFrontendUrl = new URL(frontendUrl);
    } catch (error) {
        throw new Error('FRONTEND_URL must be a valid HTTP or HTTPS origin');
    }
    if (
        !['http:', 'https:'].includes(parsedFrontendUrl.protocol) ||
        parsedFrontendUrl.origin !== frontendUrl
    ) {
        throw new Error('FRONTEND_URL must be a valid HTTP or HTTPS origin without a path');
    }

    return {
        nodeEnv,
        isProduction: nodeEnv === 'production',
        port: parsePort(env.PORT, 'PORT', 5000),
        dbHost,
        dbPort: parsePort(env.DB_PORT, 'DB_PORT', 3306),
        dbUser,
        dbPassword: env.DB_PASSWORD || '',
        dbName,
        jwtSecret,
        jwtIssuer,
        jwtAudience,
        jwtExpiresIn,
        jwtExpiresInMs,
        refreshTokenExpiresIn,
        refreshTokenExpiresInMs,
        frontendUrl
    };
};

let cachedConfig;
const getConfig = () => {
    if (!cachedConfig) {
        cachedConfig = Object.freeze(loadConfig(process.env));
    }
    return cachedConfig;
};

module.exports = { getConfig, loadConfig };
