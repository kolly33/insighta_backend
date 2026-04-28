const { verifyAccessToken } = require('../utils/jwt');
const User = require('../models/user.model');
const morgan = require('morgan');

// 1. Version Header Check
exports.versionHeader = (req, res, next) => {
    const version = req.headers['x-api-version'];
    if (version !== '1') {
        return res.status(400).json({
            status: "error",
            message: "API version header required"
        });
    }
    next();
};

// 2. Authentication Middleware
exports.authenticate = async (req, res, next) => {
    let token = req.headers.authorization?.split(' ')[1] || req.cookies?.access_token;

    if (!token) {
        return res.status(401).json({ status: 'error', message: 'Authentication required' });
    }

    const decoded = verifyAccessToken(token);
    if (!decoded) {
        return res.status(401).json({ status: 'error', message: 'Invalid or expired token' });
    }

    const user = await User.findOne({ id: decoded.id });
    if (!user || !user.is_active) {
        return res.status(403).json({ status: 'error', message: 'User is inactive or not found' });
    }

    req.user = user;
    next();
};

// 3. Role-Based Authorization
exports.authorize = (roles = []) => {
    if (typeof roles === 'string') {
        roles = [roles];
    }

    return (req, res, next) => {
        if (!req.user || (roles.length && !roles.includes(req.user.role))) {
            return res.status(403).json({ status: 'error', message: 'Permission denied' });
        }
        next();
    };
};

// 4. Request Logging (Morgan wrapper)
exports.logger = morgan(':method :url :status :res[content-length] - :response-time ms');
