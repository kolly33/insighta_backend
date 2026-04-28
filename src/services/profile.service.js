const axios = require('axios');
const Profile = require('../models/profile.model');

class ProfileService {
    async findByName(name) {
        return await Profile.findOne({ name: name.toLowerCase() });
    }

    async fetchGender(name) {
        try {
            const response = await axios.get(`https://api.genderize.io?name=${name}`);
            return response.data;
        } catch (error) {
            console.error('Error fetching gender:', error.message);
            return { gender: null, count: 0 };
        }
    }

    async fetchAge(name) {
        try {
            const response = await axios.get(`https://api.agify.io?name=${name}`);
            return response.data;
        } catch (error) {
            console.error('Error fetching age:', error.message);
            return { age: null };
        }
    }

    async fetchCountry(name) {
        try {
            const response = await axios.get(`https://api.nationalize.io?name=${name}`);
            return response.data;
        } catch (error) {
            console.error('Error fetching country:', error.message);
            return { country: [] };
        }
    }

    async createProfile(profileData) {
        const profile = new Profile(profileData);
        return await profile.save();
    }

    async findById(id) {
        return await Profile.findOne({ id });
    }

    async findAll(filters, options = {}) {
        // Build the MongoDB query object for advanced filters
        const query = {};

        // Exact match for categorical fields (case-insensitive via lowercase storage)
        if (filters.gender) {
            query.gender = filters.gender.toLowerCase();
        }
        if (filters.country_id) {
            query.country_id = filters.country_id.toUpperCase();
        }
        if (filters.age_group) {
            query.age_group = filters.age_group.toLowerCase();
        }
        // Partial, case-insensitive match for country_name (fallback from NL parser)
        if (filters.country_name) {
            query.country_name = { $regex: new RegExp(filters.country_name, 'i') };
        }

        // Numeric range filters
        if (filters.min_age !== undefined || filters.max_age !== undefined) {
            query.age = {};
            if (filters.min_age !== undefined) query.age.$gte = Number(filters.min_age);
            if (filters.max_age !== undefined) query.age.$lte = Number(filters.max_age);
        }

        if (filters.min_gender_probability !== undefined) {
            query.gender_probability = { $gte: Number(filters.min_gender_probability) };
        }
        if (filters.min_country_probability !== undefined) {
            query.country_probability = { $gte: Number(filters.min_country_probability) };
        }

        // Pagination constraints
        const page = parseInt(options.page) || 1;
        const limit = Math.min(parseInt(options.limit) || 10, 50); // default 10, max 50
        const skip = (page - 1) * limit;

        // Sorting logic
        const sortObj = {};
        if (options.sort_by) {
            const allowedSorts = ['age', 'created_at', 'gender_probability'];
            if (allowedSorts.includes(options.sort_by)) {
                sortObj[options.sort_by] = options.order === 'desc' ? -1 : 1;
            }
        }

        // Fetch paginated data along with total count
        const [total, data] = await Promise.all([
            Profile.countDocuments(query),
            Profile.find(query).sort(sortObj).skip(skip).limit(limit)
        ]);

        return {
            total,
            page,
            limit,
            total_pages: Math.ceil(total / limit),
            data
        };
    }

    async deleteById(id) {
        return await Profile.findOneAndDelete({ id });
    }
}

module.exports = new ProfileService();
