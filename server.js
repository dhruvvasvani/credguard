const { getConfig } = require('./config/env');
const config = getConfig();
const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const xss = require('xss-clean');
const hpp = require('hpp');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const { errorHandler } = require('./middleware/errorMiddleware');
const { csrfProtection } = require('./middleware/csrfMiddleware');
const db = require('./config/db');

// Handle uncaught exceptions gracefully
process.on('uncaughtException', (err) => {
    console.error('UNCAUGHT EXCEPTION! Shutting down...');
    console.error(err.name, err.message);
    process.exit(1);
});

// Initialize express
const app = express();

// Set security HTTP headers
app.use(helmet({
    contentSecurityPolicy: false, // Allows static frontend scripts & fonts
    frameguard: { action: 'deny' }, // X-Frame-Options: DENY
    noSniff: true, // X-Content-Type-Options: nosniff
    hsts: { maxAge: 31536000, includeSubDomains: true } // Strict-Transport-Security
}));

// Development logging
if (config.nodeEnv === 'development') {
    app.use(morgan('dev'));
}

// Middleware
app.use(express.json({ limit: '10kb' })); // Body parser with size limit
app.use(cookieParser()); // Cookie parser middleware

// Data sanitization against XSS
app.use(xss());

// Prevent parameter pollution
app.use(hpp());

// Enable CORS - Restrict this to YOUR frontend domains
const corsOptions = {
    origin: config.frontendUrl,
    credentials: true,
    optionsSuccessStatus: 200
};
app.use(cors(corsOptions));

// Rate Limiting (Global)
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per window
    message: { message: 'Too many requests from this IP, please try again after 15 minutes' },
});
// Apply the rate limiting middleware to all requests
app.use('/api/', limiter);
app.use('/api/', csrfProtection);

// Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/profile', require('./routes/profileRoutes'));
app.use('/api', require('./routes/locationRoutes'));
// Serve static frontend
app.use(express.static(path.join(__dirname, 'public')));

// Handle undefined routes
app.all('*', (req, res, next) => {
    res.status(404);
    next(new Error(`Can't find ${req.originalUrl} on this server!`));
});

// Custom Error Handler Middleware
app.use(errorHandler);

let server;
db.ready.then(() => {
    server = app.listen(config.port, () => {
        console.log(`Server running in ${config.nodeEnv} mode on port ${config.port}`);
    });
}).catch((error) => {
    console.error('[ERROR] Server startup failed:', error.message);
    process.exit(1);
});

// Handle unhandled promise rejections gracefully
process.on('unhandledRejection', (err) => {
    console.error('UNHANDLED REJECTION! Shutting down...');
    console.error(err.name, err.message);
    if (!server) {
        process.exit(1);
        return;
    }
    server.close(() => process.exit(1));
});
