// Keyword pre-filter + LLM moderation guard (blocks abuse with HTTP 422)
const { generateText } = require("./serviceLlm");
const { buildModerationPrompt } = require("../prompts/promptTemplates");

const BLOCKED_TERMS = [
  "idiot",
  "stupid",
  "loser",
  "moron",
  "trash",
  "hate you",
  "kill yourself",
  "kys",
  "scam",
  "bastard",
  "slut",
  "bitch",
  "fuck",
  "fucking",
  "shithead",
  "asshole",
  "abuse",
  "die",
];

function normalizeText(text) {
  return text
    .toLowerCase()
    .replace(/[@4]/g, "a")
    .replace(/[3]/g, "e")
    .replace(/[1!]/g, "i")
    .replace(/[0]/g, "o")
    .replace(/[5$]/g, "s")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function keywordCheck(text) {
  const normalized = normalizeText(text);
  for (const term of BLOCKED_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(normalized)) {
      return { allowed: false, reason: "abusive_or_profane_language" };
    }
  }
  return { allowed: true };
}

async function moderateMessage(text) {
  const preCheck = keywordCheck(text);
  if (!preCheck.allowed) {
    return preCheck;
  }

  const { systemPrompt, userPrompt } = buildModerationPrompt({ messageText: text });
  const raw = await generateText({
    systemPrompt,
    userPrompt,
    temperature: 0,
    timeoutMs: 2500,
  });

  if (!raw) {
    return { allowed: true };
  }

  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    if (parsed && parsed.allowed === false) {
      return { allowed: false, reason: parsed.reason || "abusive_or_harassing_content" };
    }
  } catch {
    // Ignore malformed LLM response when deterministic filter already passed
  }

  return { allowed: true };
}

module.exports = { moderateMessage, keywordCheck };
