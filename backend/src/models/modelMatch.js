// Match schema: String _id (supports "demo"), loopCount, monotonic lastSeq, innings/over state
const mongoose = require("mongoose");
const { Schema } = mongoose;

const matchSchema = new Schema(
  {
    _id: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
      default: "India vs Australia — Live Demo",
    },
    teamA: {
      type: String,
      required: true,
      default: "IND",
    },
    teamB: {
      type: String,
      required: true,
      default: "AUS",
    },
    battingTeam: {
      type: String,
      required: true,
      default: "IND",
    },
    bowlingTeam: {
      type: String,
      required: true,
      default: "AUS",
    },
    status: {
      type: String,
      enum: ["live", "innings_break", "completed"],
      default: "live",
    },
    loopCount: {
      type: Number,
      default: 1,
    },
    lastSeq: {
      type: Number,
      default: 0,
    },
    currentInnings: {
      type: Number,
      default: 1,
    },
    currentOver: {
      type: Number,
      default: 1,
    },
    oversLimit: {
      type: Number,
      default: 5,
    },
    activeState: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Match", matchSchema);
