const express = require('express');
const cors = require("cors");
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { logger, versionHeader, authenticate } = require('./middleware/auth.middleware');
const { authRateLimiter, apiRateLimiter } = require('./middleware/rate_limit.middleware');
const profileRoutes = require('./routes/profile.routes');
const authRoutes = require('./routes/auth.routes');

const app = express();

app.set('trust proxy', 1);

// Security and Utils
app.use(helmet());
app.use(cookieParser());
app.use(express.json());
app.use(cors({ 
    origin: process.env.FRONTEND_URL || "*", 
    credentials: true 
}));

// Logging
app.use(logger);

// Public Routes
app.get("/", (req, res) => {
  res.status(200).json({
    status: "success",
    message: "Insighta Labs+ API is running",
    version: "1.0.0"
  });
});

app.get("/favicon.ico", (req, res) => res.status(204).end());

// Auth Routes
app.use('/auth', authRateLimiter, authRoutes);

// Protected API Routes
app.use('/api', versionHeader, apiRateLimiter, authenticate);
app.use('/api/profiles', profileRoutes);

// Global Error Handler for unhandled routes
app.use((req, res, next) => {
    res.status(404).json({
        status: 'error',
        message: 'Route not found'
    });
});

module.exports = app;