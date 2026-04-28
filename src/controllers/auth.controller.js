const axios = require('axios');
const crypto = require('crypto');
const User = require('../models/user.model');
const RefreshToken = require('../models/refresh_token.model');
const { generateAccessToken, generateRefreshToken, verifyRefreshToken } = require('../utils/jwt');
const { v7: uuidv7 } = require('uuid');

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;
const GITHUB_REDIRECT_URI = process.env.GITHUB_REDIRECT_URI;

exports.githubAuth = (req, res) => {
    const { state, code_challenge } = req.query;
    
    let url = `https://github.com/login/oauth/authorize?client_id=${GITHUB_CLIENT_ID}&redirect_uri=${GITHUB_REDIRECT_URI}&scope=user:email`;
    
    if (state) url += `&state=${state}`;
    if (code_challenge) {
        url += `&code_challenge=${code_challenge}&code_challenge_method=S256`;
    }
    
    res.redirect(url);
};

exports.githubCallback = async (req, res) => {
    const { code, state, code_verifier } = req.query;

    try {
        // 1. Exchange code for access token
        const tokenResponse = await axios.post('https://github.com/login/oauth/access_token', {
            client_id: GITHUB_CLIENT_ID,
            client_secret: GITHUB_CLIENT_SECRET,
            code,
            redirect_uri: GITHUB_REDIRECT_URI,
            code_verifier // If PKCE was used
        }, {
            headers: { Accept: 'application/json' }
        });

        const githubAccessToken = tokenResponse.data.access_token;

        if (!githubAccessToken) {
            return res.status(401).json({ status: 'error', message: 'Failed to authenticate with GitHub' });
        }

        // 2. Get user info from GitHub
        const userResponse = await axios.get('https://api.github.com/user', {
            headers: { Authorization: `Bearer ${githubAccessToken}` }
        });

        const { id: githubId, login: username, email, avatar_url } = userResponse.data;

        // 3. Create or update user
        let user = await User.findOne({ github_id: githubId.toString() });
        if (!user) {
            user = new User({
                id: uuidv7(),
                github_id: githubId.toString(),
                username,
                email,
                avatar_url,
                role: 'analyst', // Default role
                last_login_at: new Date()
            });
        } else {
            user.username = username;
            user.email = email;
            user.avatar_url = avatar_url;
            user.last_login_at = new Date();
        }
        await user.save();

        // 4. Issue tokens
        const accessToken = generateAccessToken(user);
        const refreshToken = generateRefreshToken(user);

        // 5. Store refresh token
        const expiresAt = new Date();
        expiresAt.setMinutes(expiresAt.getMinutes() + 5); // 5 minutes
        
        await new RefreshToken({
            token: refreshToken,
            user_id: user.id,
            expires_at: expiresAt
        }).save();

        
        
        // Check if it's a CLI login (usually indicated by state or a specific redirect)
        if (state && state.startsWith('cli_')) {
            // This is a placeholder logic for CLI redirect. 
            // The CLI starts a server on a port, we redirect there.
            // But usually the CLI is listening on the REDIRECT_URI itself if it's localhost.
            return res.json({
                status: 'success',
                access_token: accessToken,
                refresh_token: refreshToken,
                user: {
                    username: user.username,
                    role: user.role
                }
            });
        }

        // For Web: set HTTP-only cookies
        res.cookie('access_token', accessToken, { httpOnly: true, secure: process.env.NODE_ENV === 'production' });
        res.cookie('refresh_token', refreshToken, { httpOnly: true, secure: process.env.NODE_ENV === 'production' });

        return res.redirect(process.env.FRONTEND_URL || 'http://localhost:3000/index.html');

    } catch (error) {
        console.error('Auth Error:', error.message);
        return res.status(500).json({ status: 'error', message: 'Internal server error' });
    }
};

exports.refreshToken = async (req, res) => {
    const { refresh_token } = req.body;

    if (!refresh_token) {
        return res.status(400).json({ status: 'error', message: 'Refresh token required' });
    }

    try {
        const decoded = verifyRefreshToken(refresh_token);
        if (!decoded) {
            return res.status(401).json({ status: 'error', message: 'Invalid or expired refresh token' });
        }

        const storedToken = await RefreshToken.findOne({ token: refresh_token });
        if (!storedToken) {
            return res.status(401).json({ status: 'error', message: 'Refresh token not found or already used' });
        }

        // Invalidate old token
        await RefreshToken.deleteOne({ _id: storedToken._id });

        const user = await User.findOne({ id: decoded.id });
        if (!user || !user.is_active) {
            return res.status(403).json({ status: 'error', message: 'User is inactive or not found' });
        }

        // Issue new tokens
        const newAccessToken = generateAccessToken(user);
        const newRefreshToken = generateRefreshToken(user);

        const expiresAt = new Date();
        expiresAt.setMinutes(expiresAt.getMinutes() + 5);
        
        await new RefreshToken({
            token: newRefreshToken,
            user_id: user.id,
            expires_at: expiresAt
        }).save();

        return res.json({
            status: 'success',
            access_token: newAccessToken,
            refresh_token: newRefreshToken
        });

    } catch (error) {
        return res.status(500).json({ status: 'error', message: 'Internal server error' });
    }
};

exports.logout = async (req, res) => {
    const { refresh_token } = req.body;
    
    if (refresh_token) {
        await RefreshToken.deleteOne({ token: refresh_token });
    }

    res.clearCookie('access_token');
    res.clearCookie('refresh_token');

    return res.json({
        status: 'success',
        message: 'Logged out successfully'
    });
};

exports.getMe = async (req, res) => {
    return res.json({
        status: 'success',
        data: {
            id: req.user.id,
            username: req.user.username,
            github_id: req.user.github_id,
            role: req.user.role,
            avatar_url: req.user.avatar_url,
            created_at: req.user.created_at
        }
    });
};
