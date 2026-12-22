// Ball schema: unique (matchId, seq), runs, wicket, isLegal, nullable async aiCommentary
const mongoose = require("mongoose");
const { Schema } = mongoose;

const ballSchema = new Schema(
  {
    matchId: {
      type: String,
      ref: "Match",
      required: true,
      index: true,
    },
    seq: {
      type: Number,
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
    },
    overNum: {
      type: Number,
      required: true,
    },
    ballInOver: {
      type: Number,
      required: true,
      default: 0,
    },
    isLegal: {
      type: Boolean,
      default: true,
    },
    batter: {
      type: String,
      required: true,
    },
    nonStriker: {
      type: String,
      default: "",
    },
    bowler: {
      type: String,
      required: true,
    },
    runs: {
      batter: { type: Number, default: 0 },
      extras: { type: Number, default: 0 },
      total: { type: Number, required: true, default: 0 },
      extraType: {
        type: String,
        enum: ["wide", "noball", "bye", "legbye", null],
        default: null,
      },
    },
    isWicket: {
      type: Boolean,
      default: false,
    },
    wicketType: {
      type: String,
      enum: ["bowled", "caught", "lbw", "runout", "stumped", null],
      default: null,
    },
    dismissedBatter: {
      type: String,
      default: null,
    },
    aiCommentary: {
      type: String,
      default: null, // Generated asynchronously (M6a), never blocks live delivery
    },
    scoreboard: {
      runs: { type: Number, default: 0 },
      wickets: { type: Number, default: 0 },
      overs: { type: String, default: "0.0" },
      legalBalls: { type: Number, default: 0 },
      runRate: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, loopCount: 1, innings: 1, overNum: 1 });

module.exports = mongoose.model("Ball", ballSchema);
