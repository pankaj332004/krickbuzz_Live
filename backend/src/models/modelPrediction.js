// Prediction schema: unique (matchId, userId, loopCount, innings, overNum)
const mongoose = require("mongoose");
const { Schema } = mongoose;

const predictionSchema = new Schema(
  {
    matchId: {
      type: String,
      ref: "Match",
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    loopCount: {
      type: Number,
      required: true,
      default: 1,
    },
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
    },
    overNum: {
      type: Number,
      required: true,
    },
    bucket: {
      type: String,
      required: true,
      enum: ["0-5", "6-10", "11+"],
    },
    status: {
      type: String,
      enum: ["pending", "locked", "scored"],
      default: "pending",
    },
    actualRuns: {
      type: Number,
      default: null,
    },
    pointsAwarded: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

// Enforce 1 prediction per fan per over in a given match loop
predictionSchema.index(
  { matchId: 1, userId: 1, loopCount: 1, innings: 1, overNum: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, status: 1, loopCount: 1, innings: 1, overNum: 1 });

module.exports = mongoose.model("Prediction", predictionSchema);
