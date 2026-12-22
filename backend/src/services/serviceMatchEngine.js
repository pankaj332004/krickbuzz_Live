// Atomic ball commit, scoreboard math, prediction lock/score, and manual simulation
const Match = require("../models/modelMatch");
const Ball = require("../models/modelBall");
const Prediction = require("../models/modelPrediction");
const eventBus = require("../pubsub/pubsubEventBus");
const { scoreBucket, runsToBucket, getLeaderboard } = require("./servicePrediction");
const { enqueueBallCommentary, enqueueInningsSummary } = require("./serviceCommentary");

const DEFAULT_BATTERS = [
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
];

const DEFAULT_BOWLERS = ["M. Starc", "J. Hazlewood", "P. Cummins", "A. Zampa", "G. Maxwell"];

function calculateScoreboardFromAgg(runs, wickets, legalBalls) {
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls === 0 ? 0 : Number((runs / (legalBalls / 6)).toFixed(2));
  return { runs, wickets, overs, legalBalls, runRate };
}

async function getScoreboard(matchId, loopCount, innings) {
  const agg = await Ball.aggregate([
    { $match: { matchId, loopCount, innings } },
    {
      $group: {
        _id: null,
        runs: { $sum: "$runs.total" },
        wickets: { $sum: { $cond: ["$isWicket", 1, 0] } },
        legalBalls: { $sum: { $cond: ["$isLegal", 1, 0] } },
      },
    },
  ]);
  if (!agg.length) {
    return calculateScoreboardFromAgg(0, 0, 0);
  }
  return calculateScoreboardFromAgg(agg[0].runs, agg[0].wickets, agg[0].legalBalls);
}

async function getNextPredictableOver(match) {
  const lastBall = await Ball.findOne({
    matchId: match._id,
    loopCount: match.loopCount,
    innings: match.currentInnings,
  })
    .sort({ seq: -1 })
    .lean();

  if (!lastBall) return 1;
  return Math.min(match.oversLimit, lastBall.overNum + 1);
}

function pickRandomOutcome() {
  const roll = Math.random();
  if (roll < 0.28) return { batterRuns: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.56) return { batterRuns: 1, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.68) return { batterRuns: 2, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.80) return { batterRuns: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.87) return { batterRuns: 6, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.92) return { batterRuns: 0, extras: 1, extraType: "wide", isLegal: false, isWicket: false, wicketType: null };
  if (roll < 0.95) return { batterRuns: 1, extras: 1, extraType: "noball", isLegal: false, isWicket: false, wicketType: null };
  return { batterRuns: 0, extras: 0, extraType: null, isLegal: true, isWicket: true, wicketType: "caught" };
}

async function commitNextBall(matchId, customEvent = null) {
  // Atomically advance monotonic sequence counter (never resets across demo loops)
  const match = await Match.findOneAndUpdate(
    { _id: matchId },
    { $inc: { lastSeq: 1 } },
    { new: true }
  );
  if (!match) return null;

  const seq = match.lastSeq;
  const loopCount = match.loopCount || 1;
  let innings = match.currentInnings || 1;

  const prevScoreboard = await getScoreboard(matchId, loopCount, innings);
  const overNum = Math.floor(prevScoreboard.legalBalls / 6) + 1;

  const outcome = customEvent
    ? {
        batterRuns: Number(customEvent.runs ?? customEvent.batterRuns ?? 0),
        extras: Number(customEvent.extras ?? 0),
        extraType: customEvent.extraType ?? null,
        isLegal: customEvent.isLegal !== undefined ? Boolean(customEvent.isLegal) : !["wide", "noball"].includes(customEvent.extraType),
        isWicket: Boolean(customEvent.isWicket),
        wicketType: customEvent.isWicket ? customEvent.wicketType || "caught" : null,
      }
    : pickRandomOutcome();

  const newLegalBalls = prevScoreboard.legalBalls + (outcome.isLegal ? 1 : 0);
  const ballInOver = outcome.isLegal ? ((newLegalBalls - 1) % 6) + 1 : 0;
  const totalRuns = outcome.batterRuns + outcome.extras;

  const scoreboard = calculateScoreboardFromAgg(
    prevScoreboard.runs + totalRuns,
    prevScoreboard.wickets + (outcome.isWicket ? 1 : 0),
    newLegalBalls
  );

  const batter = DEFAULT_BATTERS[prevScoreboard.wickets % DEFAULT_BATTERS.length];
  const nonStriker = DEFAULT_BATTERS[(prevScoreboard.wickets + 1) % DEFAULT_BATTERS.length];
  const bowler = DEFAULT_BOWLERS[(overNum - 1) % DEFAULT_BOWLERS.length];

  const ball = await Ball.create({
    matchId,
    seq,
    loopCount,
    innings,
    overNum,
    ballInOver,
    isLegal: outcome.isLegal,
    batter,
    nonStriker,
    bowler,
    runs: {
      batter: outcome.batterRuns,
      extras: outcome.extras,
      total: totalRuns,
      extraType: outcome.extraType,
    },
    isWicket: outcome.isWicket,
    wicketType: outcome.wicketType,
    dismissedBatter: outcome.isWicket ? batter : null,
    aiCommentary: null,
    scoreboard,
  });

  // Lock predictions as soon as the first ball of this over is bowled
  if (ballInOver === 1 || (prevScoreboard.legalBalls % 6 === 0 && !outcome.isLegal)) {
    const locked = await Prediction.updateMany(
      { matchId, loopCount, innings, overNum, status: "pending" },
      { $set: { status: "locked" } }
    );
    if (locked.modifiedCount > 0) {
      await eventBus.publish(`match:${matchId}:events`, {
        type: "prediction_locked",
        matchId,
        innings,
        over: overNum,
      });
    }
  }

  // Score predictions when the 6th legal ball completes the over
  const overCompleted = outcome.isLegal && newLegalBalls % 6 === 0;
  if (overCompleted) {
    const overAgg = await Ball.aggregate([
      { $match: { matchId, loopCount, innings, overNum } },
      { $group: { _id: null, runs: { $sum: "$runs.total" } } },
    ]);
    const actualRuns = overAgg[0]?.runs ?? 0;

    const toScore = await Prediction.find({
      matchId,
      loopCount,
      innings,
      overNum,
      status: { $in: ["pending", "locked"] },
    });

    if (toScore.length > 0) {
      await Prediction.bulkWrite(
        toScore.map((p) => ({
          updateOne: {
            filter: { _id: p._id },
            update: {
              $set: {
                status: "scored",
                actualRuns,
                pointsAwarded: scoreBucket(p.bucket, actualRuns),
              },
            },
          },
        }))
      );
    }

    const entries = await getLeaderboard(matchId, 50);
    await eventBus.publish(`match:${matchId}:events`, {
      type: "leaderboard",
      matchId,
      innings,
      over: overNum,
      actualRuns,
      bucket: runsToBucket(actualRuns),
      entries,
    });
  }

  // Advance innings or loop demo match while keeping lastSeq strictly monotonic
  const inningsEnded =
    newLegalBalls >= match.oversLimit * 6 || scoreboard.wickets >= 10;

  if (inningsEnded) {
    if (innings === 1) {
      await Match.updateOne(
        { _id: matchId },
        {
          $set: {
            currentInnings: 2,
            currentOver: 1,
            battingTeam: match.teamB,
            bowlingTeam: match.teamA,
            status: "live",
          },
        }
      );
    } else {
      await Match.updateOne(
        { _id: matchId },
        {
          $inc: { loopCount: 1 },
          $set: {
            currentInnings: 1,
            currentOver: 1,
            battingTeam: match.teamA,
            bowlingTeam: match.teamB,
            status: "live",
          },
        }
      );
    }
  } else {
    const nextOver = Math.floor(newLegalBalls / 6) + 1;
    await Match.updateOne({ _id: matchId }, { $set: { currentOver: nextOver } });
  }

  const plainBall = ball.toObject();
  eventBus.addToTailCache(plainBall);
  await eventBus.publish(`match:${matchId}:events`, {
    type: "ball",
    seq: plainBall.seq,
    matchId: plainBall.matchId,
    loopCount: plainBall.loopCount,
    innings: plainBall.innings,
    over: plainBall.overNum,
    ballInOver: plainBall.ballInOver,
    isLegal: plainBall.isLegal,
    batter: plainBall.batter,
    nonStriker: plainBall.nonStriker,
    bowler: plainBall.bowler,
    runs: plainBall.runs,
    isWicket: plainBall.isWicket,
    wicketType: plainBall.wicketType,
    dismissedBatter: plainBall.dismissedBatter,
    commentary: plainBall.aiCommentary,
    scoreboard: plainBall.scoreboard,
    createdAt: plainBall.createdAt,
  });

  // M6a: fire-and-forget async commentary (never blocks live delivery)
  enqueueBallCommentary(plainBall);

  // G2: fire-and-forget AI innings summary with 3 highlights when innings ends
  if (inningsEnded) {
    enqueueInningsSummary({
      matchId,
      loopCount,
      innings,
      battingTeam: innings === 1 ? match.teamA : match.teamB,
    });
  }

  return { ball: plainBall, scoreboard };
}

async function simulateDeliveries(matchId, count = 1, customEvent = null) {
  const exists = await Match.exists({ _id: matchId });
  if (!exists) return null;

  const balls = [];
  let scoreboard = null;
  for (let i = 0; i < count; i += 1) {
    const res = await commitNextBall(matchId, i === 0 ? customEvent : null);
    if (!res) break;
    balls.push(res.ball);
    scoreboard = res.scoreboard;
  }
  return { balls, scoreboard };
}

module.exports = {
  calculateScoreboardFromAgg,
  getScoreboard,
  getNextPredictableOver,
  commitNextBall,
  simulateDeliveries,
};
