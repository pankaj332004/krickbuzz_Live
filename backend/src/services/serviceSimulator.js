// Always-live demo match ball simulator (<= 3s interval, looping forever via monotonic seq)
const matchEngine = require("./serviceMatchEngine");
const Logger = require("../utils/utilLogger");

const MAX_INTERVAL_MS = 3000;
const MIN_INTERVAL_MS = 500;
const DEFAULT_INTERVAL_MS = 2500;

let timer = null;
let running = false;
let inFlight = false;
let activeMatchId = "demo";
let activeIntervalMs = DEFAULT_INTERVAL_MS;
let ticksCompleted = 0;

function resolveIntervalMs() {
  const raw = Number(process.env.SIM_INTERVAL_MS);
  if (!Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_INTERVAL_MS;
  }
  return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.floor(raw)));
}

function isSimulatorEnabled() {
  return String(process.env.ENABLE_SIMULATOR || "true").toLowerCase() !== "false";
}

function scheduleNextTick() {
  if (!running) return;
  timer = setTimeout(runTick, activeIntervalMs);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

async function runTick() {
  if (!running) return;
  if (inFlight) {
    scheduleNextTick();
    return;
  }

  inFlight = true;
  try {
    const result = await matchEngine.commitNextBall(activeMatchId);
    if (result?.ball) {
      ticksCompleted += 1;
    } else {
      Logger.error(`Simulator: match "${activeMatchId}" not found (ensure dbSeed has run)`);
    }
  } catch (err) {
    Logger.error(`Simulator tick error for "${activeMatchId}": ${err.message}`);
  } finally {
    inFlight = false;
    scheduleNextTick();
  }
}

function startSimulator(matchId = "demo", intervalMs = resolveIntervalMs()) {
  if (!isSimulatorEnabled()) {
    Logger.info("Simulator disabled via ENABLE_SIMULATOR=false");
    return false;
  }
  if (running) {
    return true;
  }

  activeMatchId = matchId;
  activeIntervalMs = Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.floor(intervalMs)));
  running = true;

  Logger.info(
    `Ball simulator started for match "${activeMatchId}" (interval=${activeIntervalMs}ms)`
  );
  scheduleNextTick();
  return true;
}

function stopSimulator() {
  if (!running && !timer) return;
  running = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  Logger.info(`Ball simulator stopped (ticksCompleted=${ticksCompleted})`);
}

function getSimulatorStatus() {
  return {
    running,
    inFlight,
    matchId: activeMatchId,
    intervalMs: activeIntervalMs,
    ticksCompleted,
  };
}

module.exports = {
  startSimulator,
  stopSimulator,
  isSimulatorEnabled,
  getSimulatorStatus,
};
