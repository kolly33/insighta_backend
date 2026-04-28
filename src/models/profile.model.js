const mongoose = require('mongoose');

const profileSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    name: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    gender: {
        type: String,
        required: true
    },
    gender_probability: {
        type: Number,
        required: true
    },
    age: {
        type: Number,
        required: true
    },
    age_group: {
        type: String,
        required: true,
        enum: ['child', 'teenager', 'adult', 'senior']
    },
    country_id: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: 2,
        maxlength: 2
    },
    country_name: {
        type: String,
        required: true,
        trim: true
    },
    country_probability: {
        type: Number,
        required: true
    },
    created_at: {
        type: Date,
        default: Date.now
    }
}, {
    // Disable the default _id field generation or hide it when returning JSON
    toJSON: {
        transform: function (doc, ret) {
            delete ret._id;
            delete ret.__v;
            // Convert created_at to ISO string UTC
            if (ret.created_at) {
                ret.created_at = ret.created_at.toISOString();
            }
            return ret;
        }
    }
});

profileSchema.index({ gender: 1 });
profileSchema.index({ age_group: 1 });
profileSchema.index({ country_id: 1 });
profileSchema.index({ country_name: 1 });
profileSchema.index({ age: 1 });
profileSchema.index({ created_at: -1 });
profileSchema.index({ gender_probability: -1 });
profileSchema.index({ country_probability: -1 });

const Profile = mongoose.model('Profile', profileSchema);

module.exports = Profile;
