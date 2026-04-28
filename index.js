const app = require("../src/app");
const connectDB = require("../src/config/db");

let dbReady;

module.exports = async (req, res) => {
  try {
    if (!dbReady) {
      dbReady = connectDB();
    }
    await dbReady;
    return app(req, res);
  } catch (err) {
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
};

