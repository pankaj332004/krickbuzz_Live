// Idempotent seed script: seeds admin user and always-live `demo` match
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/modelUser");
const Match = require("../models/modelMatch");
const Logger = require("../utils/utilLogger");

const SALT_ROUNDS = 10;

const DEFAULT_DEMO_STATE = {
  teamALineup: [
    "R. Sharma",
    "S. Gill",
    "V. Kohli",
    "S. Iyer",
    "KL Rahul",
    "H. Pandya",
    "R. Jadeja",
    "A. Patel",
    "J. Bumrah",
    "M. Siraj",
    "K. Yadav",
  ],
  teamBLineup: [
    "T. Head",
    "M. Marsh",
    "S. Smith",
    "M. Labuschagne",
    "G. Maxwell",
    "J. Inglis",
    "M. Stoinis",
    "P. Cummins",
    "M. Starc",
    "A. Zampa",
    "J. Hazlewood",
  ],
  teamABowlers: ["J. Bumrah", "M. Siraj", "H. Pandya", "R. Jadeja", "K. Yadav"],
  teamBBowlers: ["M. Starc", "J. Hazlewood", "P. Cummins", "A. Zampa", "G. Maxwell"],
};

async function seedAdminUser() {
  const email = (process.env.ADMIN_EMAIL || "admin@krikbuzz.live").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = (process.env.ADMIN_NAME || "Match Admin").trim();

  if (!password) {
    Logger.info("ADMIN_PASSWORD not set; skipping admin user seed");
    return null;
  }

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    Logger.info(`Admin user already exists: ${email}`);
    return existing;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const admin = await User.create({
    email,
    passwordHash,
    name,
    role: "admin",
  });

  Logger.info(`Seeded admin user: ${email}`);
  return admin;
}

async function seedDemoMatch() {
  const parsedOvers = Number(process.env.DEMO_OVERS_LIMIT);
  const oversLimit = Number.isInteger(parsedOvers) && parsedOvers > 0 ? parsedOvers : 5;

  // Use $setOnInsert so restarts never wipe live match progress or reset lastSeq
  const match = await Match.findOneAndUpdate(
    { _id: "demo" },
    {
      $setOnInsert: {
        _id: "demo",
        title: "India vs Australia — Live Demo",
        teamA: "IND",
        teamB: "AUS",
        battingTeam: "IND",
        bowlingTeam: "AUS",
        status: "live",
        loopCount: 1,
        lastSeq: 0,
        currentInnings: 1,
        currentOver: 1,
        oversLimit,
        activeState: DEFAULT_DEMO_STATE,
      },
    },
    { upsert: true, new: true }
  );

  Logger.info(
    `Demo match ready: _id=${match._id}, oversLimit=${match.oversLimit}, lastSeq=${match.lastSeq}`
  );
  return match;
}

async function seedDatabase() {
  const [admin, demoMatch] = await Promise.all([seedAdminUser(), seedDemoMatch()]);
  return { admin, demoMatch };
}

// Allow running standalone: `node src/db/dbSeed.js`
if (require.main === module) {
  require("dotenv").config();
  const connectToMongo = require("./dbConnect");

  (async () => {
    try {
      await connectToMongo();
      await seedDatabase();
      await mongoose.disconnect();
      Logger.info("Seed completed successfully");
      process.exit(0);
    } catch (err) {
      Logger.error(`Seed failed: ${err.message}`);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    }
  })();
}

module.exports = { seedDatabase, seedAdminUser, seedDemoMatch };
