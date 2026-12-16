const db = require('../config/db');
const { verifyAccessToken } = require('../utils/jwt');

/**
 * Middleware to protect routes by verifying JWT
 */
const protect = async (req, res, next) => {
    let token;

    // Authentication tokens are accepted only from the httpOnly cookie.
    if (req.cookies && req.cookies.token) {
        token = req.cookies.token;
    }

    if (token) {
        try {
            // Verify token
            const decoded = verifyAccessToken(token);

            // Get user from the token and attach to request object
            const [users] = await db.execute(
                'SELECT id, name, email, phone, age, country, state, city, pincode, avatar_url, created_at FROM users WHERE id = ?',
                [decoded.id]
            );

            if (users.length === 0) {
                return res.status(401).json({ message: 'Not authorized, user not found' });
            }

            req.user = users[0];
            next();
        } catch (error) {
            console.error('JWT Verification Error:', error.message);
            return res.status(401).json({ message: 'Not authorized, token failed' });
        }
    }

    if (!token) {
        return res.status(401).json({ message: 'Not authorized, no token provided' });
    }
};

module.exports = { protect };
