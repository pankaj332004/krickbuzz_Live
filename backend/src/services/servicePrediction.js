// Prediction business logic: creation, lock validation, scoring (10/3/0), leaderboard aggregation
const Match = require("../models/modelMatch");
const Ball = require("../models/modelBall");
const Prediction = require("../models/modelPrediction");
const { AppError } = require("../utils/utilAppError");

const VALID_BUCKETS = ["0-5", "6-10", "11+"];

function runsToBucket(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

function scoreBucket(predictedBucket, actualRuns) {
  const actualBucket = runsToBucket(actualRuns);
  const diff = Math.abs(
    VALID_BUCKETS.indexOf(predictedBucket) - VALID_BUCKETS.indexOf(actualBucket)
  );
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

function serializePrediction(p) {
  return {
    id: p._id.toString(),
    matchId: p.matchId,
    loopCount: p.loopCount,
    innings: p.innings,
    over: p.overNum,
    bucket: p.bucket,
    status: p.status,
    actualRuns: p.actualRuns,
    pointsAwarded: p.pointsAwarded,
    createdAt: p.createdAt,
  };
}

async function createPrediction({ matchId, userId, innings, over, bucket }) {
  const match = await Match.findById(matchId).lean();
  if (!match) {
    throw AppError.notFound("Match not found");
  }
  if (over > match.oversLimit) {
    throw AppError.badRequest(`'over' exceeds match oversLimit (${match.oversLimit})`);
  }
  if (innings < match.currentInnings) {
    throw AppError.conflict("Prediction window closed for this innings");
  }

  const overStarted = await Ball.exists({
    matchId,
    loopCount: match.loopCount,
    innings,
    overNum: { $gte: over },
  });
  if (overStarted) {
    throw AppError.conflict(`Predictions are locked for innings ${innings}, over ${over}`);
  }

  try {
    const prediction = await Prediction.create({
      matchId,
      userId,
      loopCount: match.loopCount,
      innings,
      overNum: over,
      bucket,
      status: "pending",
    });
    return serializePrediction(prediction);
  } catch (error) {
    if (error.code === 11000) {
      throw AppError.conflict("You have already submitted a prediction for this over");
    }
    throw error;
  }
}

async function getUserPredictions(matchId, userId) {
  const match = await Match.findById(matchId).lean();
  if (!match) {
    throw AppError.notFound("Match not found");
  }

  const predictions = await Prediction.find({
    matchId,
    userId,
    loopCount: match.loopCount,
  })
    .sort({ innings: 1, overNum: 1 })
    .lean();

  return predictions.map(serializePrediction);
}

async function getLeaderboardPage(matchId, { page = 1, limit = 50, verifyMatch = false } = {}) {
  if (verifyMatch) {
    const matchExists = await Match.exists({ _id: matchId });
    if (!matchExists) {
      throw AppError.notFound("Match not found");
    }
  }

  const skip = (page - 1) * limit;

  // Single $facet aggregation returns both total count and paginated rank slice
  const [facet] = await Prediction.aggregate([
    { $match: { matchId, status: "scored" } },
    {
      $group: {
        _id: "$userId",
        points: { $sum: { $ifNull: ["$pointsAwarded", 0] } },
        exactHits: { $sum: { $cond: [{ $eq: ["$pointsAwarded", 10] }, 1, 0] } },
        adjacentHits: { $sum: { $cond: [{ $eq: ["$pointsAwarded", 3] }, 1, 0] } },
        totalPredictions: { $sum: 1 },
      },
    },
    { $sort: { points: -1, exactHits: -1, totalPredictions: 1, _id: 1 } },
    {
      $facet: {
        metadata: [{ $count: "total" }],
        items: [
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: "users",
              localField: "_id",
              foreignField: "_id",
              as: "user",
            },
          },
          { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
        ],
      },
    },
  ]);

  const total = facet?.metadata?.[0]?.total || 0;
  const rows = facet?.items || [];
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  const leaderboard = rows.map((row, idx) => ({
    rank: skip + idx + 1,
    userId: row._id.toString(),
    name: row.user?.name || "Fan",
    points: row.points,
    exactHits: row.exactHits,
    adjacentHits: row.adjacentHits,
    totalPredictions: row.totalPredictions,
  }));

  return {
    leaderboard,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasMore: page < totalPages,
      hasPrev: page > 1,
    },
  };
}

// Flat-array convenience helper (used by WS broadcast in serviceMatchEngine)
async function getLeaderboard(matchId, limit = 50, options = {}) {
  const { leaderboard } = await getLeaderboardPage(matchId, {
    page: 1,
    limit,
    verifyMatch: Boolean(options.verifyMatch),
  });
  return leaderboard;
}

module.exports = {
  VALID_BUCKETS,
  runsToBucket,
  scoreBucket,
  createPrediction,
  getUserPredictions,
  getLeaderboard,
  getLeaderboardPage,
};
