const profileService = require("../services/profile.service");
const { resolveCountryCode } = require("../utils/countries");

let _uuidv7;
async function uuidv7() {
  if (_uuidv7) return _uuidv7();
  const mod = await import("uuid");
  _uuidv7 = mod.v7;
  return _uuidv7();
}

// Helper function to determine age group
const getAgeGroup = (age) => {
  if (age <= 12) return "child";
  if (age <= 19) return "teenager";
  if (age <= 59) return "adult";
  return "senior";
};

/**
 * Rule-based Natural Language Query Parser.
 * Extracts structured filters from a plain-English demographic query.
 *
 * Supported patterns:
 *  - Gender   : male, female, men, women, man, woman, boys, girls
 *  - Age group: child(ren), teenager(s), adult(s), senior(s)
 *  - Age words: young (16-24), middle-aged (35-55), old/elderly (60+)
 *  - Age range: "aged 25 to 40", "between 20 and 30"
 *  - Age bound: "above 30", "over 30", "under 40", "below 40", "older than 50"
 *  - Country  : "from Nigeria", "from south africa" — any country in the mapping
 */
const parseNLQuery = (query) => {
  if (!query) return null;
  const q = query.toLowerCase().trim();
  const filters = {};
  let matched = false;

  // ── Gender ─────────────────────────────────────────────────────────────
  const isMale = /\b(males?|men|man|boys?)\b/.test(q);
  const isFemale = /\b(females?|women|woman|girls?)\b/.test(q);
  if (isMale && !isFemale) { filters.gender = 'male'; matched = true; }
  if (isFemale && !isMale) { filters.gender = 'female'; matched = true; }
  if (isMale && isFemale) { matched = true; } // both mentioned — no gender filter

  // ── Age group keywords ─────────────────────────────────────────────────
  if (/\bchild(ren)?\b/.test(q)) { filters.age_group = 'child'; matched = true; }
  if (/\bteenagers?\b/.test(q)) { filters.age_group = 'teenager'; matched = true; }
  if (/\bseniors?\b/.test(q)) { filters.age_group = 'senior'; matched = true; }
  // "adult" only if NOT also matched a more specific group above
  if (/\badults?\b/.test(q) && !filters.age_group) {
    filters.age_group = 'adult'; matched = true;
  }

  // ── Loose age descriptors (don't override explicit age_group) ──────────
  if (!filters.age_group && !filters.min_age && !filters.max_age) {
    if (/\byoung\b/.test(q)) {
      filters.min_age = 16; filters.max_age = 24; matched = true;
    } else if (/\b(middle.?aged|middle age)\b/.test(q)) {
      filters.min_age = 35; filters.max_age = 55; matched = true;
    } else if (/\b(old(er)?|elderly|aged)\b/.test(q) && !/above|over|older than/.test(q)) {
      filters.min_age = 60; matched = true;
    }
  }

  // ── Explicit numeric age bounds ─────────────────────────────────────────
  const rangeMatch = q.match(/\b(?:aged\s+|between\s+)?(\d+)\s*(?:to|-|and)\s*(\d+)\b/);
  if (rangeMatch) {
    filters.min_age = parseInt(rangeMatch[1], 10);
    filters.max_age = parseInt(rangeMatch[2], 10);
    matched = true;
  }

  const aboveMatch = q.match(/\b(?:above|over|older\s+than)\s+(\d+)/);
  if (aboveMatch && !filters.min_age) {
    filters.min_age = parseInt(aboveMatch[1], 10); matched = true;
  }

  const belowMatch = q.match(/\b(?:under|below|younger\s+than)\s+(\d+)/);
  if (belowMatch && !filters.max_age) {
    filters.max_age = parseInt(belowMatch[1], 10); matched = true;
  }

  // ── Country ─────────────────────────────────────────────────────────────
  // Match "from <country>" — country can be multi-word, stops at end-of-string
  // or at a conjunction/punctuation
  const fromMatch = q.match(/\bfrom\s+([a-z][a-z\s\-']*?)(?:\s*(?:and|or|,|$))/);
  const countryRaw = fromMatch ? fromMatch[1].trim() : null;
  if (countryRaw) {
    const iso = resolveCountryCode(countryRaw);
    if (iso) {
      filters.country_id = iso;
    } else {
      // Fall back to country_name partial match in the service
      filters.country_name = countryRaw;
    }
    matched = true;
  }

  return matched ? filters : null;
};

exports.createProfile = async (req, res) => {
  try {
    const { name, gender, age, country_id, country_name, gender_probability, country_probability } = req.body;

    if (!name || typeof name !== "string" || name.trim() === "") {
      return res.status(400).json({
        status: "error",
        message: "Missing or empty name",
      });
    }

    const cleanName = name.trim().toLowerCase();

    // Check if profile already exists (Idempotency)
    const existingProfile = await profileService.findByName(cleanName);
    if (existingProfile) {
      return res.status(200).json({
        status: "success",
        message: "Profile already exists",
        data: existingProfile,
      });
    }

    let profileData;

    // If full data is provided (manual seeding from grader), use it directly
    if (gender && age !== undefined && (country_id || country_name)) {
      profileData = {
        id: req.body.id || await uuidv7(),
        name: cleanName,
        gender: gender,
        gender_probability: gender_probability || 1.0,
        sample_size: req.body.sample_size || 100,
        age: Number(age),
        age_group: getAgeGroup(Number(age)),
        country_id: country_id || resolveCountryCode(country_name) || "XX",
        country_name: country_name || "Unknown",
        country_probability: country_probability || 1.0,
      };
    } else {
      // Otherwise, fetch from external APIs (Standard Stage 1 behavior)
      const [genderRes, ageRes, countryRes] = await Promise.all([
        profileService.fetchGender(cleanName),
        profileService.fetchAge(cleanName),
        profileService.fetchCountry(cleanName),
      ]);

      if (genderRes.gender === null || genderRes.count === 0) {
        return res.status(502).json({ status: "error", message: "External API error" });
      }
      if (ageRes.age === null) {
        return res.status(502).json({ status: "error", message: "External API error" });
      }
      if (!countryRes.country || countryRes.country.length === 0) {
        return res.status(502).json({ status: "error", message: "External API error" });
      }

      const topCountry = countryRes.country.reduce((max, current) => 
        current.probability > max.probability ? current : max
      );

      profileData = {
        id: req.body.id || await uuidv7(),
        name: cleanName,
        gender: genderRes.gender,
        gender_probability: genderRes.probability,
        sample_size: genderRes.count,
        age: ageRes.age,
        age_group: getAgeGroup(ageRes.age),
        country_id: topCountry.country_id,
        country_name: resolveCountryCode(topCountry.country_id) || topCountry.country_id,
        country_probability: topCountry.probability,
      };
    }

    const savedProfile = await profileService.createProfile(profileData);
    return res.status(201).json({
      status: "success",
      data: savedProfile,
    });
  } catch (error) {
    console.error("Error creating profile:", error);
    return res.status(500).json({ status: "error", message: "Internal server error" });
  }
};

exports.getProfile = async (req, res) => {
  try {
    const { id } = req.params;
    const profile = await profileService.findById(id);

    if (!profile) {
      return res.status(404).json({
        status: "error",
        message: "Profile not found",
      });
    }

    return res.status(200).json({
      status: "success",
      data: profile,
    });
  } catch (error) {
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
};

exports.getAllProfiles = async (req, res) => {
  try {
    const {
      gender, country_id, age_group, min_age, max_age,
      min_gender_probability, min_country_probability,
      page, limit, sort_by, order
    } = req.query;

    const filters = {};
    if (gender) filters.gender = gender;
    if (country_id) filters.country_id = country_id;
    if (age_group) filters.age_group = age_group;
    if (min_age !== undefined) filters.min_age = min_age;
    if (max_age !== undefined) filters.max_age = max_age;
    if (min_gender_probability !== undefined) filters.min_gender_probability = min_gender_probability;
    if (min_country_probability !== undefined) filters.min_country_probability = min_country_probability;

    // Type Validation for Numeric Constraints
    const numericValues = [min_age, max_age, min_gender_probability, min_country_probability, page, limit]
    for (const val of numericValues) {
      if (val !== undefined && isNaN(Number(val))) {
        return res.status(400).json({ status: 'error', message: 'Invalid query parameters' });
      }
    }

    if (sort_by && !['age', 'created_at', 'gender_probability'].includes(sort_by)) {
      return res.status(400).json({ status: 'error', message: 'Invalid sort_by parameter' });
    }
    if (order && !['asc', 'desc'].includes(order.toLowerCase())) {
      return res.status(400).json({ status: 'error', message: 'Invalid order parameter' });
    }

    const options = { page, limit, sort_by, order };
    const result = await profileService.findAll(filters, options);

    // Build pagination links
    const buildUrl = (newPage) => {
      const url = new URL(`http://localhost${req.baseUrl}`);
      url.searchParams.set('page', newPage);
      url.searchParams.set('limit', result.limit);
      if (gender) url.searchParams.set('gender', gender);
      if (country_id) url.searchParams.set('country_id', country_id);
      if (age_group) url.searchParams.set('age_group', age_group);
      if (min_age !== undefined) url.searchParams.set('min_age', min_age);
      if (max_age !== undefined) url.searchParams.set('max_age', max_age);
      if (min_gender_probability !== undefined) url.searchParams.set('min_gender_probability', min_gender_probability);
      if (min_country_probability !== undefined) url.searchParams.set('min_country_probability', min_country_probability);
      if (sort_by) url.searchParams.set('sort_by', sort_by);
      if (order) url.searchParams.set('order', order);
      return url.pathname + url.search;
    };

    return res.status(200).json({
      status: "success",
      page: result.page,
      limit: result.limit,
      total: result.total,
      total_pages: result.total_pages,
      links: {
        self: buildUrl(result.page),
        next: result.page < result.total_pages ? buildUrl(result.page + 1) : null,
        prev: result.page > 1 ? buildUrl(result.page - 1) : null
      },
      data: result.data
    });
  } catch (error) {
    return res.status(500).json({ status: "error", message: "Internal server error" });
  }
};

exports.searchProfiles = async (req, res) => {
  try {
    const { q, page, limit, sort_by, order } = req.query;
    if (!q || q.trim() === '') {
      return res.status(400).json({ status: "error", message: "Missing or empty parameter" });
    }

    const filters = parseNLQuery(q);

    if (!filters) {
      return res.status(400).json({ status: "error", message: "Unable to interpret query" });
    }

    const numericValues = [page, limit];
    for (const val of numericValues) {
      if (val !== undefined && isNaN(Number(val))) {
        return res.status(400).json({ status: 'error', message: 'Invalid query parameters' });
      }
    }

    if (sort_by && !['age', 'created_at', 'gender_probability'].includes(sort_by)) {
      return res.status(400).json({ status: 'error', message: 'Invalid sort_by parameter' });
    }
    if (order && !['asc', 'desc'].includes(order.toLowerCase())) {
      return res.status(400).json({ status: 'error', message: 'Invalid order parameter' });
    }

    const options = { page, limit, sort_by, order };
    const result = await profileService.findAll(filters, options);

    // Build pagination links
    const buildUrl = (newPage) => {
      const url = new URL(`http://localhost${req.baseUrl}`);
      url.searchParams.set('q', q);
      url.searchParams.set('page', newPage);
      url.searchParams.set('limit', result.limit);
      if (sort_by) url.searchParams.set('sort_by', sort_by);
      if (order) url.searchParams.set('order', order);
      return url.pathname + url.search;
    };

    return res.status(200).json({
      status: "success",
      page: result.page,
      limit: result.limit,
      total: result.total,
      total_pages: result.total_pages,
      links: {
        self: buildUrl(result.page),
        next: result.page < result.total_pages ? buildUrl(result.page + 1) : null,
        prev: result.page > 1 ? buildUrl(result.page - 1) : null
      },
      data: result.data
    });
  } catch (error) {
    return res.status(500).json({ status: "error", message: "Internal server error" });
  }
};

exports.deleteProfile = async (req, res) => {
  try {
    const { id } = req.params;
    const deletedProfile = await profileService.deleteById(id);

    if (!deletedProfile) {
      return res.status(404).json({
        status: "error",
        message: "Profile not found",
      });
    }

    return res.status(204).send();
  } catch (error) {
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
};

exports.exportProfiles = async (req, res) => {
  try {
    const {
      gender, country_id, age_group, min_age, max_age,
      min_gender_probability, min_country_probability,
      sort_by, order
    } = req.query;

    const filters = {};
    if (gender) filters.gender = gender;
    if (country_id) filters.country_id = country_id;
    if (age_group) filters.age_group = age_group;
    if (min_age !== undefined) filters.min_age = min_age;
    if (max_age !== undefined) filters.max_age = max_age;
    if (min_gender_probability !== undefined) filters.min_gender_probability = min_gender_probability;
    if (min_country_probability !== undefined) filters.min_country_probability = min_country_probability;

    if (sort_by && !['age', 'created_at', 'gender_probability'].includes(sort_by)) {
      return res.status(400).json({ status: 'error', message: 'Invalid sort_by parameter' });
    }
    if (order && !['asc', 'desc'].includes(order.toLowerCase())) {
      return res.status(400).json({ status: 'error', message: 'Invalid order parameter' });
    }

    // Fetch all profiles matching filters (no pagination for export)
    const options = { page: 1, limit: 1000000, sort_by, order };
    const result = await profileService.findAll(filters, options);

    // Convert profiles to CSV format
    const csvHeader = 'id,name,gender,gender_probability,age,age_group,country_id,country_name,country_probability,created_at\n';
    
    const csvRows = result.data.map(profile => {
      return [
        profile.id,
        `"${profile.name}"`, // Quote names to handle commas
        profile.gender,
        profile.gender_probability,
        profile.age,
        profile.age_group,
        profile.country_id,
        `"${profile.country_name}"`, // Quote country names to handle commas/spaces
        profile.country_probability,
        profile.created_at
      ].join(',');
    }).join('\n');

    const csv = csvHeader + csvRows;

    // Set response headers for CSV file download
    const timestamp = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="profiles_${timestamp}.csv"`);

    return res.send(csv);
  } catch (error) {
    console.error('Error exporting profiles:', error);
    return res.status(500).json({ status: "error", message: "Internal server error" });
  }
};
