// Match read/query & formatting logic (delegates simulation to matchEngine)
const Match = require("../models/modelMatch");
const Ball = require("../models/modelBall");
const InningsSummary = require("../models/modelInningsSummary");
const matchEngine = require("./serviceMatchEngine");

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

  const [scoreboard, recentBalls, summaries, nextPredictableOver] = await Promise.all([
    matchEngine.getScoreboard(match._id, match.loopCount, match.currentInnings),
    Ball.find({ matchId: match._id }).sort({ seq: -1 }).limit(20).lean(),
    InningsSummary.find({ matchId: match._id, loopCount: match.loopCount })
      .sort({ innings: 1 })
      .lean(),
    matchEngine.getNextPredictableOver(match),
  ]);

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
    recentBalls: recentBalls.reverse().map(formatBall),
    summaries,
  };
}

async function getBallsSince(matchId, since = 0, limit = 200) {
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) return null;

  // Fetch limit + 1 to detect whether more balls exist without an extra count query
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
  listMatches,
  getMatchDetails,
  getBallsSince,
  simulateMatchBalls,
};
