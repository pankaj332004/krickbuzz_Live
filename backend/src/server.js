// Entry point: HTTP + WebSocket server bootstrap, DB seed, simulator, and graceful shutdown
const http = require("http");
const { config, validateConfig } = require("./config");
const app = require("./app");
const connectToMongo = require("./db/dbConnect");
const { seedDatabase } = require("./db/dbSeed");
const eventBus = require("./pubsub/pubsubEventBus");
const wsHub = require("./ws/wsHub");
const { startSimulator, stopSimulator } = require("./services/serviceSimulator");
const Logger = require("./utils/utilLogger");

let server = null;
let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  Logger.info(`Received ${signal}; shutting down gracefully...`);

  try {
    stopSimulator();
    await wsHub.close();

    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }

    await eventBus.close();
    await connectToMongo.disconnectMongo();
    Logger.info("Shutdown complete");
    process.exit(0);
  } catch (err) {
    Logger.error(`Error during shutdown: ${err.message}`);
    process.exit(1);
  }
}

async function startServer() {
  try {
    validateConfig();
    await connectToMongo(config.mongodbUri);
    await seedDatabase();
    await eventBus.connect();

    server = http.createServer(app);
    wsHub.attach(server);

    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.port, resolve);
    });

    Logger.info(
      `Krikbuzz Live backend [${config.instanceId}] listening on http://localhost:${config.port} (WS at /ws)`
    );

    // Always-live demo match simulator (skipped when ENABLE_SIMULATOR=false on secondary nodes)
    startSimulator("demo", config.simIntervalMs);
  } catch (err) {
    Logger.error(`Server startup failed: ${err.message}`);
    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  Logger.error(`Unhandled rejection: ${reason?.message || reason}`);
});
process.on("uncaughtException", (err) => {
  Logger.error(`Uncaught exception: ${err.stack || err.message}`);
  shutdown("uncaughtException");
});

startServer();
