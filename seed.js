const dns = require('dns');
dns.setServers(['1.1.1.1', '8.8.8.8']);

console.log('🔍 Testing DNS resolution for MongoDB SRV...');
dns.resolveSrv('_mongodb._tcp.cluster0.cucyctz.mongodb.net', (err, addresses) => {
    if (err) {
        console.error('❌ DNS Resolution failed:', err.message);
    } else {
        console.log('✅ DNS Resolution successful:', addresses.length, 'addresses found');
    }
});

/**
 * seed.js — Idempotent seed script for the Queryable Intelligence Engine.
 * 
 * Usage:
 *   node seed.js
 *   node seed.js --file ./custom_seed.json
 * 
 * The script performs upserts (insert or skip if name already exists)
 * to ensure idempotency — safe to run multiple times.
 */

require('dotenv').config();
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');

// ---------------------------------------------------------------------------
// Determine seed file path (override via --file flag)
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const fileArgIdx = args.indexOf('--file');
const seedFilePath = fileArgIdx !== -1 && args[fileArgIdx + 1]
    ? path.resolve(args[fileArgIdx + 1])
    : path.join(__dirname, 'seed_profiles.json');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function getAgeGroup(age) {
    if (age <= 12) return 'child';
    if (age <= 19) return 'teenager';
    if (age <= 59) return 'adult';
    return 'senior';
}

let _uuidv7;
async function generateUUID() {
    if (!_uuidv7) {
        const mod = await import('uuid');
        _uuidv7 = mod.v7;
    }
    return _uuidv7();
}

// ---------------------------------------------------------------------------
// Database connection
// ---------------------------------------------------------------------------
const MONGO_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!MONGO_URI) {
    console.error('❌  MONGODB_URI is not set in your .env file.');
    process.exit(1);
}

async function connectDB() {
    console.log('🔗 Attemping to connect to MongoDB...');
    console.log('📍 URI:', MONGO_URI.substring(0, 20) + '...');
    try {
        await mongoose.connect(MONGO_URI, {
            serverSelectionTimeoutMS: 30000,
            connectTimeoutMS: 30000,
        });
        console.log('✅  Connected to MongoDB');
    } catch (err) {
        console.error('❌  Connection error:', err.message);
        throw err;
    }
}

// ---------------------------------------------------------------------------
// Load Profile model (re-use existing schema)
// ---------------------------------------------------------------------------
const Profile = require('./src/models/profile.model');

// ---------------------------------------------------------------------------
// Main seeding logic
// ---------------------------------------------------------------------------
async function seed() {
    // Read and parse seed file
    if (!fs.existsSync(seedFilePath)) {
        console.error(`❌  Seed file not found: ${seedFilePath}`);
        process.exit(1);
    }

    const raw = fs.readFileSync(seedFilePath, 'utf-8');
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (e) {
        console.error('❌  Failed to parse seed file JSON:', e.message);
        process.exit(1);
    }

    const profiles = parsed.profiles || parsed; // support both { profiles: [] } and plain []
    if (!Array.isArray(profiles) || profiles.length === 0) {
        console.error('❌  No profiles found in seed file.');
        process.exit(1);
    }

    console.log(`📦  Loaded ${profiles.length} profiles from seed file.`);

    const bulkOps = [];
    for (const p of profiles) {
        const name = (p.name || '').trim().toLowerCase();
        if (!name) continue;

        const doc = {
            id: await generateUUID(),
            name,
            gender: p.gender,
            gender_probability: p.gender_probability,
            age: p.age,
            age_group: p.age_group || getAgeGroup(p.age),
            country_id: (p.country_id || '').toUpperCase(),
            country_name: p.country_name || '',
            country_probability: p.country_probability,
        };

        bulkOps.push({
            updateOne: {
                filter: { name: doc.name },
                update: { $setOnInsert: doc },
                upsert: true,
            }
        });
    }

    console.log(`🚀  Executing bulk upsert for ${bulkOps.length} records...`);
    const result = await Profile.bulkWrite(bulkOps, { ordered: false });

    console.log(`\n✅  Seeding complete:`);
    console.log(`   Upserted (New) : ${result.upsertedCount}`);
    console.log(`   Matched (Skip) : ${result.matchedCount}`);
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
(async () => {
    try {
        await connectDB();
        await seed();
    } catch (err) {
        console.error('❌  Fatal error during seeding:', err.message);
    } finally {
        await mongoose.disconnect();
        console.log('🔌  Disconnected from MongoDB');
        process.exit(0);
    }
})();
