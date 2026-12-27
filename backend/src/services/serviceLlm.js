// Provider-agnostic LLM client (Gemini / OpenAI-compatible / deterministic fallback)
// Includes automatic 429 cooldown handling so Free Tier RPM limits never spam errors.
const Logger = require("../utils/utilLogger");

let rateLimitCooldownUntil = 0;

async function extractErrorReason(res) {
  try {
    const errJson = await res.json();
    return errJson?.error?.message || errJson?.message || "";
  } catch {
    return "";
  }
}

function parseRetryDelayMs(detail, fallbackMs = 10000) {
  if (!detail) return fallbackMs;

  // Daily quota exhausted -> back off for 15 minutes so logs aren't flooded
  if (/per day/i.test(detail)) {
    return 15 * 60 * 1000;
  }

  const match = detail.match(/(?:retry|try again) in\s+([\d.]+)s/i);
  if (match) {
    const sec = Number(match[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(60000, Math.ceil(sec * 1000) + 500);
    }
  }
  return fallbackMs;
}

async function generateText({ systemPrompt, userPrompt, temperature = 0, timeoutMs = 8000 }) {
  const apiKey = (process.env.LLM_API_KEY || "").trim();
  const provider = (process.env.LLM_PROVIDER || "gemini").trim().toLowerCase();
  const model = (process.env.LLM_MODEL || "gemini-3.5-flash-lite").trim();

  if (!apiKey || provider === "mock") {
    return null;
  }

  // Respect active 429 cooldown window so callers fall back silently
  if (Date.now() < rateLimitCooldownUntil) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { temperature },
        }),
      });
      if (!res.ok) {
        const detail = await extractErrorReason(res);
        if (res.status === 429) {
          const delayMs = parseRetryDelayMs(detail);
          rateLimitCooldownUntil = Date.now() + delayMs;
        }
        throw new Error(`Gemini HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
      }
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    // OpenAI-compatible endpoint (Groq, OpenRouter, etc.)
    const baseUrl = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").trim().replace(/\/$/, "");
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature,
        messages: [
          ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      const detail = await extractErrorReason(res);
      if (res.status === 429) {
        const delayMs = parseRetryDelayMs(detail);
        rateLimitCooldownUntil = Date.now() + delayMs;
      }
      throw new Error(`LLM HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch (err) {
    const reason = err.name === "AbortError" ? `Timed out after ${timeoutMs}ms` : err.message;
    Logger.error(`LLM call failed (${provider}/${model}): ${reason}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { generateText };
