const mysql = require('mysql2/promise');
const { getConfig } = require('./env');
const config = getConfig();

// Create connection pool
const pool = mysql.createPool({
    host: config.dbHost,
    port: config.dbPort,
    user: config.dbUser,
    password: config.dbPassword,
    database: config.dbName,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

const ready = (async () => {
    const rootConn = await mysql.createConnection({
        host: config.dbHost,
        port: config.dbPort,
        user: config.dbUser,
        password: config.dbPassword
    });
    try {
        await rootConn.query(`CREATE DATABASE IF NOT EXISTS \`${config.dbName}\`;`);
    } finally {
        await rootConn.end();
    }

    const connection = await pool.getConnection();
    try {
        console.log(`[SUCCESS] MySQL Database connected successfully (${config.dbName})`);
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(50) NOT NULL,
                email VARCHAR(100) NOT NULL UNIQUE,
                phone VARCHAR(15) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                age INT NULL,
                country VARCHAR(50) NULL,
                state VARCHAR(50) NULL,
                city VARCHAR(50) NULL,
                pincode VARCHAR(10) NULL,
                avatar_url VARCHAR(255) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        const [avatarColumn] = await connection.execute(
            "SHOW COLUMNS FROM users LIKE 'avatar_url'"
        );
        if (avatarColumn.length === 0) {
            await connection.execute(
                'ALTER TABLE users ADD COLUMN avatar_url VARCHAR(255) NULL'
            );
        }
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS refresh_tokens (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                token_hash CHAR(64) NOT NULL UNIQUE,
                family_id CHAR(36) NOT NULL,
                user_id INT NOT NULL,
                expires_at DATETIME NOT NULL,
                revoked_at DATETIME NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_refresh_tokens_family (family_id),
                INDEX idx_refresh_tokens_user (user_id),
                CONSTRAINT fk_refresh_tokens_user
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);
        console.log('[SUCCESS] Users and refresh token tables are ready.');
    } finally {
        connection.release();
    }
})();

pool.ready = ready;

module.exports = pool;

