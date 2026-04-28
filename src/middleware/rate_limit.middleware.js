const rateLimit = require('express-rate-limit');

exports.authRateLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 10,
    keyGenerator: (req) => req.ip || req.headers['x-forwarded-for'] || 'anonymous',
    message: {
        status: 'error',
        message: 'Too many requests from this IP, please try again after a minute'
    },
    standardHeaders: true,
    legacyHeaders: false,
    validate: false
});

exports.apiRateLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 60,
    keyGenerator: (req) => req.user ? req.user.id : (req.ip || 'anonymous'),
    message: {
        status: 'error',
        message: 'Rate limit exceeded, please try again after a minute'
    },
    standardHeaders: true,
    legacyHeaders: false,
    validate: false
});


