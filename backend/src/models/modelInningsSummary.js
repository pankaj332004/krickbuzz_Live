// InningsSummary schema: 3 grounded AI highlights per innings (G2)
const mongoose = require("mongoose");
const { Schema } = mongoose;

const inningsSummarySchema = new Schema(
  {
    matchId: {
      type: String,
      ref: "Match",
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
    summaryText: {
      type: String,
      default: "",
    },
    highlights: {
      type: [String],
      required: true,
      default: [],
    },
  },
  { timestamps: true }
);

inningsSummarySchema.index({ matchId: 1, loopCount: 1, innings: 1 }, { unique: true });

module.exports = mongoose.model("InningsSummary", inningsSummarySchema);
