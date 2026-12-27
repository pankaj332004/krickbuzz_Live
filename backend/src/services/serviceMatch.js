// Match read/query, creation, full scorecard, and win-probability logic
const Match = require("../models/modelMatch");
const Ball = require("../models/modelBall");
const InningsSummary = require("../models/modelInningsSummary");
const matchEngine = require("./serviceMatchEngine");
const { AppError } = require("../utils/utilAppError");

function formatBall(ball) {
  return {
    type: "ball",
    seq: ball.seq,
    matchId: ball.matchId,
    loopCount: ball.loopCount,
    innings: ball.innings,
    over: ball.overNum,
    ballInOver: ball.ballInOver,
    isLegal: ball.isLegal,
    batter: ball.batter,
    nonStriker: ball.nonStriker || "",
    bowler: ball.bowler,
    runs: {
      batter: ball.runs?.batter ?? 0,
      extras: ball.runs?.extras ?? 0,
      total: ball.runs?.total ?? 0,
      extraType: ball.runs?.extraType ?? null,
    },
    isWicket: Boolean(ball.isWicket),
    wicketType: ball.wicketType ?? null,
    dismissedBatter: ball.dismissedBatter ?? null,
    commentary: ball.aiCommentary ?? null,
    scoreboard: ball.scoreboard || {
      runs: 0,
      wickets: 0,
      overs: "0.0",
      legalBalls: 0,
      runRate: 0,
    },
    createdAt: ball.createdAt,
  };
}

function computeWinProbability({ match, firstInningsRuns, secondScoreboard }) {
  if (!match || match.currentInnings !== 2) return null;

  const target = firstInningsRuns + 1;
  const totalBalls = (match.oversLimit || 5) * 6;
  const ballsRemaining = Math.max(0, totalBalls - (secondScoreboard.legalBalls || 0));
  const runsNeeded = Math.max(0, target - (secondScoreboard.runs || 0));
  const wicketsInHand = Math.max(0, 10 - (secondScoreboard.wickets || 0));
  const requiredRunRate =
    ballsRemaining === 0 ? (runsNeeded > 0 ? 99.99 : 0) : Number((runsNeeded / (ballsRemaining / 6)).toFixed(2));

  let battingWinPct = 50;
  if (runsNeeded <= 0) {
    battingWinPct = 100;
  } else if (ballsRemaining === 0 || wicketsInHand === 0) {
    battingWinPct = 0;
  } else {
    const expectedParRemaining = (ballsRemaining / 6) * 8.5 * (0.45 + 0.055 * wicketsInHand);
    const advantage = (expectedParRemaining - runsNeeded) / Math.max(8, target * 0.28);
    const sigmoid = 1 / (1 + Math.exp(-advantage * 2.2));
    battingWinPct = Math.min(98, Math.max(2, Math.round(sigmoid * 100)));
  }

  return {
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    battingWinPct,
    bowlingWinPct: 100 - battingWinPct,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
  };
}

async function createMatch({ id, title, teamA, teamB, oversLimit = 5 }) {
  const existing = await Match.exists({ _id: id });
  if (existing) {
    throw AppError.conflict(`Match with id '${id}' already exists`);
  }

  const created = await Match.create({
    _id: id,
    title,
    teamA,
    teamB,
    battingTeam: teamA,
    bowlingTeam: teamB,
    status: "live",
    loopCount: 1,
    lastSeq: 0,
    currentInnings: 1,
    currentOver: 1,
    oversLimit,
  });

  return {
    id: created._id,
    title: created.title,
    teamA: created.teamA,
    teamB: created.teamB,
    battingTeam: created.battingTeam,
    bowlingTeam: created.bowlingTeam,
    status: created.status,
    loopCount: created.loopCount,
    currentInnings: created.currentInnings,
    currentOver: created.currentOver,
    oversLimit: created.oversLimit,
    nextPredictableOver: 1,
    lastSeq: created.lastSeq,
  };
}

async function listMatches() {
  const matches = await Match.find().sort({ updatedAt: -1 }).lean();

  return Promise.all(
    matches.map(async (match) => {
      const [scoreboard, nextPredictableOver] = await Promise.all([
        matchEngine.getScoreboard(match._id, match.loopCount, match.currentInnings),
        matchEngine.getNextPredictableOver(match),
      ]);

      return {
        id: match._id,
        title: match.title,
        teamA: match.teamA,
        teamB: match.teamB,
        battingTeam: match.battingTeam,
        bowlingTeam: match.bowlingTeam,
        status: match.status,
        loopCount: match.loopCount,
        currentInnings: match.currentInnings,
        currentOver: match.currentOver,
        oversLimit: match.oversLimit,
        nextPredictableOver,
        lastSeq: match.lastSeq,
        scoreboard,
        updatedAt: match.updatedAt,
      };
    })
  );
}

async function getMatchDetails(matchId) {
  const match = await Match.findById(matchId).lean();
  if (!match) return null;

  const [scoreboard, firstInningsSb, recentBalls, summaries, nextPredictableOver] =
    await Promise.all([
      matchEngine.getScoreboard(match._id, match.loopCount, match.currentInnings),
      match.currentInnings === 2
        ? matchEngine.getScoreboard(match._id, match.loopCount, 1)
        : Promise.resolve(null),
      Ball.find({ matchId: match._id }).sort({ seq: -1 }).limit(20).lean(),
      InningsSummary.find({ matchId: match._id, loopCount: match.loopCount })
        .sort({ innings: 1 })
        .lean(),
      matchEngine.getNextPredictableOver(match),
    ]);

  const winProbability =
    match.currentInnings === 2 && firstInningsSb
      ? computeWinProbability({
          match,
          firstInningsRuns: firstInningsSb.runs,
          secondScoreboard: scoreboard,
        })
      : null;

  return {
    match: {
      id: match._id,
      title: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      battingTeam: match.battingTeam,
      bowlingTeam: match.bowlingTeam,
      status: match.status,
      loopCount: match.loopCount,
      currentInnings: match.currentInnings,
      currentOver: match.currentOver,
      oversLimit: match.oversLimit,
      nextPredictableOver,
      lastSeq: match.lastSeq,
    },
    scoreboard,
    winProbability,
    recentBalls: recentBalls.reverse().map(formatBall),
    summaries,
  };
}

async function getFullScorecard(matchId) {
  const match = await Match.findById(matchId).lean();
  if (!match) return null;

  const balls = await Ball.find({
    matchId,
    loopCount: match.loopCount,
    innings: match.currentInnings,
  })
    .sort({ seq: 1 })
    .lean();

  const batMap = new Map();
  const bowlMap = new Map();
  const overMap = new Map();
  const fallOfWickets = [];

  for (const b of balls) {
    // Batting stats
    if (!batMap.has(b.batter)) {
      batMap.set(b.batter, {
        batter: b.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissalText: "not out",
      });
    }
    const bat = batMap.get(b.batter);
    const batRuns = b.runs?.batter ?? 0;
    bat.runs += batRuns;
    if (b.isLegal) bat.balls += 1;
    if (batRuns === 4) bat.fours += 1;
    if (batRuns === 6) bat.sixes += 1;

    if (b.isWicket) {
      const outName = b.dismissedBatter || b.batter;
      if (!batMap.has(outName)) {
        batMap.set(outName, {
          batter: outName,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: true,
          dismissalText: `${b.wicketType || "out"} b ${b.bowler}`,
        });
      } else {
        const outBatter = batMap.get(outName);
        outBatter.isOut = true;
        outBatter.dismissalText = `${b.wicketType || "out"} b ${b.bowler}`;
      }

      fallOfWickets.push({
        wicketNum: fallOfWickets.length + 1,
        score: b.scoreboard?.runs ?? 0,
        over: `${Math.max(0, b.overNum - 1)}.${b.ballInOver}`,
        batter: outName,
        dismissal: `${b.wicketType || "out"} b ${b.bowler}`,
      });
    }

    // Bowling stats
    if (!bowlMap.has(b.bowler)) {
      bowlMap.set(b.bowler, {
        bowler: b.bowler,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
      });
    }
    const bowl = bowlMap.get(b.bowler);
    if (b.isLegal) bowl.legalBalls += 1;
    bowl.runs += b.runs?.total ?? 0;
    if (b.isWicket) bowl.wickets += 1;

    // Manhattan per-over breakdown
    if (!overMap.has(b.overNum)) {
      overMap.set(b.overNum, { over: b.overNum, runs: 0, wickets: 0 });
    }
    const ov = overMap.get(b.overNum);
    ov.runs += b.runs?.total ?? 0;
    if (b.isWicket) ov.wickets += 1;
  }

  const batting = [...batMap.values()].map((b) => ({
    ...b,
    strikeRate: b.balls === 0 ? 0 : Number(((b.runs / b.balls) * 100).toFixed(1)),
  }));

  const bowling = [...bowlMap.values()].map((bw) => ({
    bowler: bw.bowler,
    overs: `${Math.floor(bw.legalBalls / 6)}.${bw.legalBalls % 6}`,
    runs: bw.runs,
    wickets: bw.wickets,
    economy: bw.legalBalls === 0 ? 0 : Number((bw.runs / (bw.legalBalls / 6)).toFixed(2)),
  }));

  const oversBreakdown = [...overMap.values()].sort((a, b) => a.over - b.over);

  const [scoreboard, firstInningsSb] = await Promise.all([
    matchEngine.getScoreboard(match._id, match.loopCount, match.currentInnings),
    match.currentInnings === 2
      ? matchEngine.getScoreboard(match._id, match.loopCount, 1)
      : Promise.resolve(null),
  ]);

  const winProbability =
    match.currentInnings === 2 && firstInningsSb
      ? computeWinProbability({
          match,
          firstInningsRuns: firstInningsSb.runs,
          secondScoreboard: scoreboard,
        })
      : null;

  return {
    matchId: match._id,
    innings: match.currentInnings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    scoreboard,
    winProbability,
    batting,
    bowling,
    fallOfWickets,
    oversBreakdown,
  };
}

async function getBallsSince(matchId, since = 0, limit = 200) {
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) return null;

  const rows = await Ball.find({ matchId, seq: { $gt: since } })
    .sort({ seq: 1 })
    .limit(limit + 1)
    .lean();

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const balls = pageRows.map(formatBall);
  const nextCursor = balls.length > 0 ? balls[balls.length - 1].seq : since;

  return {
    balls,
    pagination: {
      limit,
      hasMore,
      nextCursor,
    },
  };
}

async function simulateMatchBalls(matchId, count = 1, customEvent = null) {
  const result = await matchEngine.simulateDeliveries(matchId, count, customEvent);
  if (!result) return null;

  return {
    balls: result.balls.map(formatBall),
    scoreboard: result.scoreboard,
  };
}

module.exports = {
  formatBall,
  createMatch,
  listMatches,
  getMatchDetails,
  getFullScorecard,
  getBallsSince,
  simulateMatchBalls,
  computeWinProbability,
};
