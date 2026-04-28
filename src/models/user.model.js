const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    github_id: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    username: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    email: {
        type: String,
        required: false,
        lowercase: true,
        trim: true,
        sparse: true,
        index: true
    },
    avatar_url: {
        type: String,
        required: false
    },
    role: {
        type: String,
        enum: ['admin', 'analyst'],
        default: 'analyst',
        index: true
    },
    is_active: {
        type: Boolean,
        default: true,
        index: true
    },
    last_login_at: {
        type: Date,
        required: false
    }
}, {
    timestamps: { createdAt: 'created_at', updatedAt: false },
    toJSON: {
        transform: function (doc, ret) {
            delete ret._id;
            delete ret.__v;
            return ret;
        }
    }
});

// Compound index for efficient RBAC queries
userSchema.index({ role: 1, is_active: 1 });

// Index for finding active users
userSchema.index({ is_active: 1, created_at: -1 });

const User = mongoose.model('User', userSchema);

module.exports = User;
