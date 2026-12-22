// 50-client WebSocket fan-out latency (< 1s) & reconnect replay verification script
// Run while the backend server is running: `npm run test:ws`
const assert = require("node:assert/strict");
const WebSocket = require("ws");

const WS_BASE = (process.env.TEST_WS_URL || "ws://localhost:4000/ws").replace(/\/$/, "");
const MATCH_ID = process.env.TEST_MATCH_ID || "demo";
const CLIENT_COUNT = Number(process.env.TEST_CLIENT_COUNT || 50);
const TARGET_LIVE_BALLS = 2;
const MAX_SPREAD_MS = 1000;

function openClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timeout = setTimeout(() => {
      ws.terminate();
      reject(new Error(`Timeout connecting to ${url}`));
    }, 5000);

    ws.once("open", () => {
      clearTimeout(timeout);
      resolve(ws);
    });
    ws.once("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

async function waitForBalls(ws, count, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const received = [];
    const timer = setTimeout(() => {
      ws.off("message", onMsg);
      reject(new Error(`Timed out waiting for ${count} ball(s); got ${received.length}`));
    }, timeoutMs);

    function onMsg(data) {
      const msg = JSON.parse(data.toString());
      if (msg.type === "ball") {
        received.push(msg);
        if (received.length >= count) {
          clearTimeout(timer);
          ws.off("message", onMsg);
          resolve(received);
        }
      }
    }

    ws.on("message", onMsg);
  });
}

async function run() {
  console.log(`Connecting ${CLIENT_COUNT} WS clients to ${WS_BASE}?matchId=${MATCH_ID} ...`);
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => openClient(`${WS_BASE}?matchId=${MATCH_ID}`))
  );

  // seq -> Array<{ clientIdx, receivedAt }>
  const arrivalsBySeq = new Map();
  const seenPerClient = clients.map(() => new Set());

  clients.forEach((ws, idx) => {
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type !== "ball") return;

      assert.equal(typeof msg.seq, "number", "ball.seq must be a number");
      assert.equal(seenPerClient[idx].has(msg.seq), false, `Duplicate seq ${msg.seq} on client ${idx}`);
      seenPerClient[idx].add(msg.seq);

      const list = arrivalsBySeq.get(msg.seq) || [];
      list.push({ idx, at: Date.now() });
      arrivalsBySeq.set(msg.seq, list);
    });
  });

  // Wait until at least TARGET_LIVE_BALLS have reached ALL 50 clients
  const deadline = Date.now() + 20000;
  let completedSeqs = [];
  while (Date.now() < deadline) {
    completedSeqs = [...arrivalsBySeq.entries()]
      .filter(([, list]) => list.length === CLIENT_COUNT)
      .map(([seq]) => seq)
      .sort((a, b) => a - b);

    if (completedSeqs.length >= TARGET_LIVE_BALLS) break;
    await new Promise((r) => setTimeout(r, 150));
  }

  assert.ok(
    completedSeqs.length >= TARGET_LIVE_BALLS,
    `Expected ${TARGET_LIVE_BALLS} balls on all ${CLIENT_COUNT} clients; got ${completedSeqs.length}`
  );

  let worstSpreadMs = 0;
  for (const seq of completedSeqs) {
    const times = arrivalsBySeq.get(seq).map((item) => item.at);
    const spread = Math.max(...times) - Math.min(...times);
    worstSpreadMs = Math.max(worstSpreadMs, spread);
    console.log(`  seq=${seq}: delivered to ${times.length}/${CLIENT_COUNT} clients (spread=${spread}ms)`);
    assert.ok(spread < MAX_SPREAD_MS, `seq=${seq} fan-out spread ${spread}ms exceeded ${MAX_SPREAD_MS}ms`);
  }

  // Reconnect replay test: disconnect one client, wait for 2 new balls, reconnect with since=<lastSeq>
  const lastSeq = completedSeqs[completedSeqs.length - 1];
  console.log(`Testing reconnect replay from since=${lastSeq} ...`);
  clients.forEach((ws) => ws.close());

  const watcher = await openClient(`${WS_BASE}?matchId=${MATCH_ID}`);
  const newLiveBalls = await waitForBalls(watcher, 2, 15000);
  const expectedSeqs = newLiveBalls.map((b) => b.seq).filter((s) => s > lastSeq);
  watcher.close();

  const replayClient = await openClient(`${WS_BASE}?matchId=${MATCH_ID}&since=${lastSeq}`);
  const replayed = await waitForBalls(replayClient, expectedSeqs.length, 10000);
  replayClient.close();

  const replayedSeqs = replayed.map((b) => b.seq);
  for (let i = 1; i < replayedSeqs.length; i += 1) {
    assert.ok(replayedSeqs[i] > replayedSeqs[i - 1], "Replayed seq must strictly increase");
  }
  for (const s of expectedSeqs) {
    assert.ok(replayedSeqs.includes(s), `Missing replayed seq=${s} (got ${replayedSeqs.join(",")})`);
  }

  console.log(
    `PASS: ${CLIENT_COUNT} clients max spread=${worstSpreadMs}ms (<${MAX_SPREAD_MS}ms); replay returned [${replayedSeqs.join(", ")}] with zero gaps/duplicates.`
  );
  process.exit(0);
}

run().catch((err) => {
  console.error(`FAIL: ${err.message}`);
  process.exit(1);
});
