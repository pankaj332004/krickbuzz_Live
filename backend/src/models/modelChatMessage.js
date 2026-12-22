// ChatMessage schema: approved fan messages per match
const mongoose = require("mongoose");
const { Schema } = mongoose;

const chatMessageSchema = new Schema(
  {
    matchId: {
      type: String,
      ref: "Match",
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: {
      type: String,
      required: true,
    },
    text: {
      type: String,
      required: true,
      maxlength: 500,
    },
    moderationStatus: {
      type: String,
      enum: ["approved"],
      default: "approved",
    },
  },
  { timestamps: true }
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });

module.exports = mongoose.model("ChatMessage", chatMessageSchema);
