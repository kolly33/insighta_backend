const express = require("express");
const router = express.Router();
const profileController = require("../controllers/profile.controller");
const { authorize } = require("../middleware/auth.middleware");




// Admin-only: Create profile
router.post("/", authorize('admin'), profileController.createProfile);

// Public (authenticated): Search profiles (must be before /:id to match /search)
router.get("/search", profileController.searchProfiles);

// Public (authenticated): Export profiles as CSV (must be before /:id to match /export)
router.get("/export", profileController.exportProfiles);

// Public (authenticated): Get single profile
router.get("/:id", profileController.getProfile);

// Public (authenticated): Get all profiles
router.get("/", profileController.getAllProfiles);

// Admin-only: Delete profile
router.delete("/:id", authorize('admin'), profileController.deleteProfile);






module.exports = router;