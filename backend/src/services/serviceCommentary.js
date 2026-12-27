// Async non-blocking commentary queue (M6a) and AI innings summary (G2)
const Ball = require("../models/modelBall");
const InningsSummary = require("../models/modelInningsSummary");
const eventBus = require("../pubsub/pubsubEventBus");
const { generateText } = require("./serviceLlm");
const {
  buildBallCommentaryPrompt,
  buildInningsSummaryPrompt,
} = require("../prompts/promptTemplates");
const Logger = require("../utils/utilLogger");

const MAX_CONCURRENCY = 2;
const MAX_QUEUE_SIZE = 200;
const ROUTINE_COMMENTARY_MIN_GAP_MS = 8000; // Keeps simulator <= 7.5 RPM (safe for 10-15 RPM Free Tiers)

const queue = [];
let activeWorkers = 0;
let lastCommentaryLlmAt = 0;

function buildBallFacts(ball) {
  return {
    innings: ball.innings,
    over: `${Math.max(0, ball.overNum - 1)}.${ball.ballInOver}`,
    batter: ball.batter,
    bowler: ball.bowler,
    runsBatter: ball.runs?.batter ?? 0,
    runsExtras: ball.runs?.extras ?? 0,
    extraType: ball.runs?.extraType ?? null,
    totalRuns: ball.runs?.total ?? 0,
    isWicket: Boolean(ball.isWicket),
    wicketType: ball.wicketType ?? null,
    dismissedBatter: ball.dismissedBatter ?? null,
  };
}

function buildFallbackCommentary(facts) {
  if (facts.isWicket) {
    return `WICKET! ${facts.bowler} dismisses ${facts.dismissedBatter || facts.batter} (${facts.wicketType || "out"}) at ${facts.over}.`;
  }
  if (facts.extraType === "wide") {
    return `Wide from ${facts.bowler}; ${facts.totalRuns} extra run(s) added.`;
  }
  if (facts.extraType === "noball") {
    return `No-ball from ${facts.bowler}; ${facts.totalRuns} run(s) off the delivery.`;
  }
  if (facts.runsBatter === 6) {
    return `SIX! ${facts.batter} clears the ropes off ${facts.bowler}.`;
  }
  if (facts.runsBatter === 4) {
    return `FOUR! ${facts.batter} finds the boundary against ${facts.bowler}.`;
  }
  if (facts.totalRuns === 0) {
    return `Dot ball — ${facts.bowler} keeps ${facts.batter} quiet.`;
  }
  return `${facts.batter} picks up ${facts.totalRuns} run(s) off ${facts.bowler}.`;
}

async function generateBallCommentary(ball) {
  const facts = buildBallFacts(ball);
  const fallback = buildFallbackCommentary(facts);

  // Save daily LLM quota when no fans are watching the match live
  const wsHub = require("../ws/wsHub");
  if (wsHub.getSubscriberCount(ball.matchId) === 0) {
    return fallback;
  }

  // Always use LLM for key moments (wickets, 4s, 6s); pace routine balls to stay under Free Tier RPM caps
  const isKeyMoment = facts.isWicket || facts.runsBatter === 4 || facts.runsBatter === 6;
  const now = Date.now();
  if (!isKeyMoment && now - lastCommentaryLlmAt < ROUTINE_COMMENTARY_MIN_GAP_MS) {
    return fallback;
  }
  lastCommentaryLlmAt = now;

  const { systemPrompt, userPrompt } = buildBallCommentaryPrompt({ ballFacts: facts });
  const raw = await generateText({
    systemPrompt,
    userPrompt,
    temperature: 0.2,
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 8000,
  });

  if (!raw) return fallback;
  // Ensure single line, strip surrounding quotes if any
  const line = raw.replace(/\s+/g, " ").replace(/^["']|["']$/g, "").trim();
  return line || fallback;
}

async function processBallJob(ball) {
  const commentary = await generateBallCommentary(ball);

  await Ball.updateOne(
    { matchId: ball.matchId, seq: ball.seq },
    { $set: { aiCommentary: commentary } }
  );

  await eventBus.publish(`match:${ball.matchId}:events`, {
    type: "commentary",
    matchId: ball.matchId,
    seq: ball.seq,
    commentary,
  });
}

async function extractInningsFacts(matchId, loopCount, innings, battingTeam) {
  const scope = { matchId, loopCount, innings };

  const [totalsAgg, topBatAgg, topBowlAgg] = await Promise.all([
    Ball.aggregate([
      { $match: scope },
      {
        $group: {
          _id: null,
          runs: { $sum: "$runs.total" },
          wickets: { $sum: { $cond: ["$isWicket", 1, 0] } },
          legalBalls: { $sum: { $cond: ["$isLegal", 1, 0] } },
          fours: { $sum: { $cond: [{ $eq: ["$runs.batter", 4] }, 1, 0] } },
          sixes: { $sum: { $cond: [{ $eq: ["$runs.batter", 6] }, 1, 0] } },
        },
      },
    ]),
    Ball.aggregate([
      { $match: scope },
      {
        $group: {
          _id: "$batter",
          runs: { $sum: "$runs.batter" },
          balls: { $sum: { $cond: ["$isLegal", 1, 0] } },
        },
      },
      { $sort: { runs: -1, balls: 1 } },
      { $limit: 1 },
    ]),
    Ball.aggregate([
      { $match: scope },
      {
        $group: {
          _id: "$bowler",
          wickets: { $sum: { $cond: ["$isWicket", 1, 0] } },
          runsConceded: { $sum: "$runs.total" },
        },
      },
      { $sort: { wickets: -1, runsConceded: 1 } },
      { $limit: 1 },
    ]),
  ]);

  const totals = totalsAgg[0] || { runs: 0, wickets: 0, legalBalls: 0, fours: 0, sixes: 0 };
  const overs = `${Math.floor(totals.legalBalls / 6)}.${totals.legalBalls % 6}`;
  const runRate = totals.legalBalls === 0 ? 0 : Number((totals.runs / (totals.legalBalls / 6)).toFixed(2));

  return {
    battingTeam: battingTeam || "Batting team",
    innings,
    runs: totals.runs,
    wickets: totals.wickets,
    overs,
    runRate,
    fours: totals.fours,
    sixes: totals.sixes,
    topScorer: topBatAgg[0]
      ? { batter: topBatAgg[0]._id, runs: topBatAgg[0].runs, balls: topBatAgg[0].balls }
      : null,
    topBowler: topBowlAgg[0]
      ? {
          bowler: topBowlAgg[0]._id,
          wickets: topBowlAgg[0].wickets,
          runsConceded: topBowlAgg[0].runsConceded,
        }
      : null,
  };
}

function buildFallbackSummary(facts) {
  const highlights = [
    `${facts.battingTeam} finished innings ${facts.innings} at ${facts.runs}/${facts.wickets} in ${facts.overs} overs (RR ${facts.runRate}).`,
    facts.topScorer
      ? `Top scorer: ${facts.topScorer.batter} with ${facts.topScorer.runs} off ${facts.topScorer.balls} ball(s).`
      : `Boundary count: ${facts.fours} four(s) and ${facts.sixes} six(es).`,
    facts.topBowler
      ? `Best bowling: ${facts.topBowler.bowler} took ${facts.topBowler.wickets} wicket(s) for ${facts.topBowler.runsConceded} runs.`
      : `Innings featured ${facts.fours} four(s) and ${facts.sixes} six(es).`,
  ];

  return {
    summaryText: highlights[0],
    highlights,
  };
}

async function processInningsSummaryJob({ matchId, loopCount, innings, battingTeam }) {
  const facts = await extractInningsFacts(matchId, loopCount, innings, battingTeam);
  const fallback = buildFallbackSummary(facts);

  let summaryText = fallback.summaryText;
  let highlights = fallback.highlights;

  const { systemPrompt, userPrompt } = buildInningsSummaryPrompt({ inningsFacts: facts });
  const raw = await generateText({
    systemPrompt,
    userPrompt,
    temperature: 0.2,
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 4000,
  });

  if (raw) {
    try {
      const match = raw.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match ? match[0] : raw);
      if (Array.isArray(parsed?.highlights) && parsed.highlights.length === 3) {
        highlights = parsed.highlights.map((h) => String(h).trim()).filter(Boolean);
        if (parsed.summaryText) {
          summaryText = String(parsed.summaryText).trim();
        }
      }
    } catch {
      // Keep deterministic fallback highlights
    }
  }

  if (highlights.length !== 3) {
    highlights = fallback.highlights;
  }

  await InningsSummary.findOneAndUpdate(
    { matchId, loopCount, innings },
    {
      $set: {
        summaryText,
        highlights,
      },
    },
    { upsert: true, new: true }
  );

  await eventBus.publish(`match:${matchId}:events`, {
    type: "innings_summary",
    matchId,
    loopCount,
    innings,
    summaryText,
    highlights,
  });
}

function drainQueue() {
  while (activeWorkers < MAX_CONCURRENCY && queue.length > 0) {
    const job = queue.shift();
    activeWorkers += 1;

    Promise.resolve()
      .then(() =>
        job.kind === "summary"
          ? processInningsSummaryJob(job.payload)
          : processBallJob(job.payload)
      )
      .catch((err) => {
        Logger.error(`Async AI job (${job.kind}) failed: ${err.message}`);
      })
      .finally(() => {
        activeWorkers -= 1;
        drainQueue();
      });
  }
}

function enqueue(job) {
  if (queue.length >= MAX_QUEUE_SIZE) {
    queue.shift(); // Drop oldest to keep live commentary fresh under backpressure
  }
  queue.push(job);
  setImmediate(drainQueue);
}

// Fire-and-forget — NEVER awaits inside the live ball delivery path
function enqueueBallCommentary(ball) {
  if (!ball || !ball.matchId || !Number.isInteger(ball.seq)) return;
  enqueue({ kind: "ball", payload: ball });
}

function enqueueInningsSummary({ matchId, loopCount, innings, battingTeam }) {
  if (!matchId || !Number.isInteger(loopCount) || !Number.isInteger(innings)) return;
  enqueue({ kind: "summary", payload: { matchId, loopCount, innings, battingTeam } });
}

module.exports = {
  enqueueBallCommentary,
  enqueueInningsSummary,
  generateBallCommentary,
  buildFallbackCommentary,
};
