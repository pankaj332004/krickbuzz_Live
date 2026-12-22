// Mongoose connection with safe SRV DNS fallback and replica-set capability check
const dns = require("dns");
const mongoose = require("mongoose");
const Logger = require("../utils/utilLogger");

let replicaSetSupported = false;

mongoose.connection.on("error", (err) => {
  Logger.error(`MongoDB runtime error: ${err.message}`);
});

mongoose.connection.on("disconnected", () => {
  Logger.info("MongoDB disconnected");
});

function isSrvDnsError(err) {
  return (
    err &&
    typeof err.message === "string" &&
    /querySrv\s+(ECONNREFUSED|ETIMEOUT|ESERVFAIL|ENOTFOUND)/i.test(err.message)
  );
}

async function connectWithDnsFallback(uri) {
  const options = { serverSelectionTimeoutMS: 5000 };

  try {
    await mongoose.connect(uri, options);
  } catch (err) {
    if (!uri.startsWith("mongodb+srv://") || !isSrvDnsError(err)) {
      throw err;
    }

    const fallbackServers = (process.env.MONGODB_DNS_SERVERS || "8.8.8.8,1.1.1.1")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    Logger.info(
      `SRV DNS lookup failed (${err.message}); retrying with DNS servers: ${fallbackServers.join(", ")}`
    );
    dns.setServers(fallbackServers);
    await mongoose.connect(uri, options);
  }
}

async function connectToMongo(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error("MONGODB_URI environment variable is not set");
  }

  try {
    await connectWithDnsFallback(uri);
    Logger.info("MongoDB connected");

    if (mongoose.connection.readyState !== 1) {
      throw new Error(`Mongoose not ready (state: ${mongoose.connection.readyState})`);
    }

    // Check replica-set capability safely (standalone local MongoDB throws on replSetGetStatus)
    try {
      const adminDb = mongoose.connection.getClient().db().admin();
      const status = await adminDb.command({ replSetGetStatus: 1 });
      replicaSetSupported = Boolean(status?.set);
    } catch {
      replicaSetSupported = false;
    }

    if (replicaSetSupported) {
      Logger.info("MongoDB replica set detected (multi-document transactions enabled)");
    } else {
      Logger.info(
        "Standalone MongoDB detected (no replica set; running without multi-document transactions)"
      );
    }

    return mongoose.connection;
  } catch (error) {
    Logger.error(`MongoDB connection error: ${error.message}`);
    throw error;
  }
}

async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

function supportsTransactions() {
  return replicaSetSupported;
}

connectToMongo.connectToMongo = connectToMongo;
connectToMongo.disconnectMongo = disconnectMongo;
connectToMongo.supportsTransactions = supportsTransactions;

module.exports = connectToMongo;
