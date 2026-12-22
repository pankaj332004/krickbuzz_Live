// Fan chat business logic: history fetch, rate limit (5/10s), AI moderation (422), persist & publish
const Match = require("../models/modelMatch");
const ChatMessage = require("../models/modelChatMessage");
const chatRateLimiter = require("../middleware/middlewareRateLimit");
const { moderateMessage } = require("./serviceModeration");
const eventBus = require("../pubsub/pubsubEventBus");
const { AppError } = require("../utils/utilAppError");

function serializeMessage(msg) {
  return {
    id: msg._id.toString(),
    matchId: msg.matchId,
    userId: msg.userId.toString(),
    userName: msg.userName,
    text: msg.text,
    createdAt: msg.createdAt,
  };
}

async function getMatchChat(matchId, { before = null, limit = 50 } = {}) {
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    throw AppError.notFound("Match not found");
  }

  const filter = { matchId, moderationStatus: "approved" };
  if (before) {
    filter._id = { $lt: before };
  }

  // Fetch limit + 1 newest-first so live incoming messages never shift pages
  const rows = await ChatMessage.find(filter)
    .sort({ _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;
  const messages = slice.reverse().map(serializeMessage);
  const nextCursor = hasMore && messages.length > 0 ? messages[0].id : null;

  return {
    messages,
    pagination: {
      limit,
      hasMore,
      nextCursor,
    },
  };
}

async function postChatMessage({ matchId, userId, userName, text }) {
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    throw AppError.notFound("Match not found");
  }

  // Sliding-window rate limit: 5 messages per 10 seconds
  const rate = await chatRateLimiter.isAllowed(`${matchId}:${userId}`);
  if (!rate.allowed) {
    throw AppError.tooManyRequests("Rate limit exceeded. Maximum 5 messages per 10 seconds.");
  }

  // AI moderation guard: reject abuse with HTTP 422 (not stored, not broadcast)
  const moderation = await moderateMessage(text);
  if (!moderation.allowed) {
    throw AppError.unprocessable("Message blocked by moderation", {
      reason: moderation.reason || "abusive_content",
    });
  }

  const created = await ChatMessage.create({
    matchId,
    userId,
    userName,
    text,
    moderationStatus: "approved",
  });

  const message = serializeMessage(created);

  await eventBus.publish(`match:${matchId}:events`, {
    type: "chat",
    matchId,
    message,
  });

  return message;
}

module.exports = { getMatchChat, postChatMessage };
