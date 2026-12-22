// REST contract integration tests against a running backend server.
// Run with: `npm run test:integration` (override URL via TEST_BASE_URL)
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const BASE_URL = (process.env.TEST_BASE_URL || "http://localhost:4000").replace(/\/$/, "");

async function api(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

describe("Krikbuzz Live REST Contract", () => {
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const fanEmail = `FanTest.${uniqueId}@Example.COM`;
  const fanPassword = "StrongPassword123";
  let fanToken = "";
  let refreshToken = "";

  it("GET /api/health returns { status: 'ok' }", async () => {
    const res = await api("/api/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ok");
  });

  it("POST /api/auth/signup creates a normalized fan user (ignoring role='admin')", async () => {
    const res = await api("/api/auth/signup", {
      method: "POST",
      body: { email: fanEmail, password: fanPassword, name: "  Test   Fan  ", role: "admin" },
    });
    assert.equal(res.status, 201);
    assert.equal(typeof res.body.token, "string");
    assert.equal(typeof res.body.refreshToken, "string");
    assert.equal(res.body.user.role, "fan");
    assert.equal(res.body.user.email, fanEmail.toLowerCase());
    assert.equal(res.body.user.name, "Test Fan");

    fanToken = res.body.token;
    refreshToken = res.body.refreshToken;
  });

  it("POST /api/auth/signup rejects duplicate email with 409", async () => {
    const res = await api("/api/auth/signup", {
      method: "POST",
      body: { email: fanEmail.toLowerCase(), password: fanPassword, name: "Duplicate" },
    });
    assert.equal(res.status, 409);
  });

  it("POST /api/auth/login accepts normalized email", async () => {
    const res = await api("/api/auth/login", {
      method: "POST",
      body: { email: `  ${fanEmail}  `, password: fanPassword },
    });
    assert.equal(res.status, 200);
    assert.equal(typeof res.body.token, "string");
    fanToken = res.body.token;
    refreshToken = res.body.refreshToken;
  });

  it("POST /api/auth/refresh rotates tokens and rejects refresh token as Bearer", async () => {
    const badBearer = await api("/api/auth/me", { token: refreshToken });
    assert.equal(badBearer.status, 401);

    const oldRefresh = refreshToken;
    const rotated = await api("/api/auth/refresh", {
      method: "POST",
      body: { refreshToken: oldRefresh },
    });
    assert.equal(rotated.status, 200);
    assert.equal(typeof rotated.body.token, "string");
    assert.notEqual(rotated.body.refreshToken, oldRefresh);

    const reuse = await api("/api/auth/refresh", {
      method: "POST",
      body: { refreshToken: oldRefresh },
    });
    assert.equal(reuse.status, 401);

    // Re-login to get fresh valid token after reuse revocation
    const login = await api("/api/auth/login", {
      method: "POST",
      body: { email: fanEmail, password: fanPassword },
    });
    fanToken = login.body.token;
  });

  it("GET /api/matches includes demo match and GET /balls?since=0 is ordered", async () => {
    const matchesRes = await api("/api/matches");
    assert.equal(matchesRes.status, 200);
    assert.ok(matchesRes.body.matches.some((m) => m.id === "demo"));

    const ballsRes = await api("/api/matches/demo/balls?since=0");
    assert.equal(ballsRes.status, 200);
    assert.ok(Array.isArray(ballsRes.body.balls));
    for (let i = 1; i < ballsRes.body.balls.length; i += 1) {
      assert.ok(ballsRes.body.balls[i].seq > ballsRes.body.balls[i - 1].seq);
    }
  });

  it("POST /api/matches/demo/simulate rejects unauthenticated (401) and fan (403)", async () => {
    const unauth = await api("/api/matches/demo/simulate", { method: "POST" });
    assert.equal(unauth.status, 401);

    const asFan = await api("/api/matches/demo/simulate", { method: "POST", token: fanToken });
    assert.equal(asFan.status, 403);
  });

  it("POST /api/matches/demo/predictions validates bucket and rejects duplicate", async () => {
    const badBucket = await api("/api/matches/demo/predictions", {
      method: "POST",
      token: fanToken,
      body: { innings: 1, over: 5, bucket: "20+" },
    });
    assert.equal(badBucket.status, 400);

    const matchesRes = await api("/api/matches");
    const demo = matchesRes.body.matches.find((m) => m.id === "demo");
    const targetInnings = demo.currentInnings === 1 ? 2 : demo.currentInnings;
    const targetOver = demo.currentInnings === 1 ? 1 : demo.oversLimit;

    const first = await api("/api/matches/demo/predictions", {
      method: "POST",
      token: fanToken,
      body: { innings: targetInnings, over: targetOver, bucket: "6-10" },
    });
    assert.ok([201, 409].includes(first.status));

    if (first.status === 201) {
      const dup = await api("/api/matches/demo/predictions", {
        method: "POST",
        token: fanToken,
        body: { innings: targetInnings, over: targetOver, bucket: "0-5" },
      });
      assert.equal(dup.status, 409);
    }

    const lb = await api("/api/matches/demo/leaderboard");
    assert.equal(lb.status, 200);
    assert.ok(Array.isArray(lb.body.leaderboard));
  });

  it("POST /api/matches/demo/chat blocks abuse (422) and enforces 5/10s rate limit (429)", async () => {
    const abused = await api("/api/matches/demo/chat", {
      method: "POST",
      token: fanToken,
      body: { text: "You are an idiot" },
    });
    assert.equal(abused.status, 422);

    let saw429 = false;
    for (let i = 0; i < 6; i += 1) {
      const msg = await api("/api/matches/demo/chat", {
        method: "POST",
        token: fanToken,
        body: { text: `Great match cheer #${i + 1}!` },
      });
      if (msg.status === 429) {
        saw429 = true;
        break;
      }
      assert.equal(msg.status, 201);
    }
    assert.equal(saw429, true, "Expected HTTP 429 within 6 rapid messages");
  });

  it("POST /api/matches/demo/ask answers grounded questions and refuses unanswerable ones", async () => {
    const stat = await api("/api/matches/demo/ask", {
      method: "POST",
      token: fanToken,
      body: { question: "What is the current score?" },
    });
    assert.equal(stat.status, 200);
    assert.equal(typeof stat.body.answer, "string");
    assert.ok(stat.body.answer.length > 0);

    const refusal = await api("/api/matches/demo/ask", {
      method: "POST",
      token: fanToken,
      body: { question: "What is the weather forecast tomorrow?" },
    });
    assert.equal(refusal.status, 200);
    assert.equal(refusal.body.refused, true);
  });

  it("POST /api/auth/logout revokes access token immediately", async () => {
    const out = await api("/api/auth/logout", { method: "POST", token: fanToken });
    assert.equal(out.status, 200);

    const reused = await api("/api/auth/me", { token: fanToken });
    assert.equal(reused.status, 401);
  });
});
