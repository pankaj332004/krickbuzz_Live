// Grounded Ask-the-Match: intent router -> MongoDB agg facts -> refusal gate -> LLM + numeric verifier
const Match = require("../models/modelMatch");
const Ball = require("../models/modelBall");
const { generateText } = require("./serviceLlm");
const { buildAskMatchPrompt } = require("../prompts/promptTemplates");
const { AppError } = require("../utils/utilAppError");

function detectIntent(question) {
  const q = question.toLowerCase();

  if (/(weather|rain|pitch|toss|umpire|stadium|crowd|age|salary|girlfriend|wife|net worth|tomorrow|next match|who will win|predict)/.test(q)) {
    return "unsupported";
  }
  if (/(top scorer|most runs|highest scorer|leading run|best bat|who scored the most)/.test(q)) {
    return "top_scorer";
  }
  if (/(top bowler|most wickets|highest wicket|leading wicket|best bowl|who took the most)/.test(q)) {
    return "top_bowler";
  }
  if (/(last over|previous over|recent over|this over)/.test(q)) {
    return "last_over";
  }
  if (/(wicket|dismissed|out|fallen)/.test(q)) {
    return "wickets_list";
  }
  if (/(score|runs|run rate|overs|summary|status|how many)/.test(q)) {
    return "score_summary";
  }
  return "unsupported";
}

function collectNumbers(value, out = new Set()) {
  if (typeof value === "number" && Number.isFinite(value)) {
    out.add(String(value));
    out.add(value.toFixed(2));
    return out;
  }
  if (typeof value === "string") {
    const matches = value.match(/\d+(?:\.\d+)?/g);
    if (matches) matches.forEach((m) => out.add(m));
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectNumbers(item, out));
    return out;
  }
  if (value && typeof value === "object") {
    Object.values(value).forEach((v) => collectNumbers(v, out));
  }
  return out;
}

function passesNumericVerification(answer, facts) {
  const allowed = collectNumbers(facts, new Set(["1", "2", "3"]));
  const tokens = answer.match(/\d+(?:\.\d+)?/g) || [];
  return tokens.every((num) => allowed.has(num));
}

async function extractFacts(match, intent) {
  const scope = { matchId: match._id, loopCount: match.loopCount, innings: match.currentInnings };

  if (intent === "top_scorer") {
    const rows = await Ball.aggregate([
      { $match: scope },
      {
        $group: {
          _id: "$batter",
          runs: { $sum: "$runs.batter" },
          ballsFaced: { $sum: { $cond: ["$isLegal", 1, 0] } },
          fours: { $sum: { $cond: [{ $eq: ["$runs.batter", 4] }, 1, 0] } },
          sixes: { $sum: { $cond: [{ $eq: ["$runs.batter", 6] }, 1, 0] } },
        },
      },
      { $sort: { runs: -1, ballsFaced: 1 } },
      { $limit: 1 },
    ]);
    return rows.length ? { topScorer: { batter: rows[0]._id, runs: rows[0].runs, balls: rows[0].ballsFaced, fours: rows[0].fours, sixes: rows[0].sixes } } : null;
  }

  if (intent === "top_bowler") {
    const rows = await Ball.aggregate([
      { $match: scope },
      {
        $group: {
          _id: "$bowler",
          wickets: { $sum: { $cond: ["$isWicket", 1, 0] } },
          runsConceded: { $sum: "$runs.total" },
          legalBalls: { $sum: { $cond: ["$isLegal", 1, 0] } },
        },
      },
      { $sort: { wickets: -1, runsConceded: 1 } },
      { $limit: 1 },
    ]);
    return rows.length
      ? {
          topBowler: {
            bowler: rows[0]._id,
            wickets: rows[0].wickets,
            runsConceded: rows[0].runsConceded,
            overs: `${Math.floor(rows[0].legalBalls / 6)}.${rows[0].legalBalls % 6}`,
          },
        }
      : null;
  }

  if (intent === "last_over") {
    const lastBall = await Ball.findOne(scope).sort({ seq: -1 }).lean();
    if (!lastBall) return null;
    const overBalls = await Ball.find({ ...scope, overNum: lastBall.overNum })
      .sort({ seq: 1 })
      .lean();
    const runs = overBalls.reduce((sum, b) => sum + (b.runs?.total || 0), 0);
    const wickets = overBalls.filter((b) => b.isWicket).length;
    return { over: lastBall.overNum, runs, wickets, deliveries: overBalls.length };
  }

  if (intent === "wickets_list") {
    const wickets = await Ball.find({ ...scope, isWicket: true })
      .sort({ seq: 1 })
      .select("overNum ballInOver dismissedBatter batter bowler wicketType")
      .lean();
    return {
      totalWickets: wickets.length,
      wickets: wickets.map((w) => ({
        batter: w.dismissedBatter || w.batter,
        bowler: w.bowler,
        wicketType: w.wicketType || "out",
        over: `${Math.max(0, w.overNum - 1)}.${w.ballInOver}`,
      })),
    };
  }

  if (intent === "score_summary") {
    const agg = await Ball.aggregate([
      { $match: scope },
      {
        $group: {
          _id: null,
          runs: { $sum: "$runs.total" },
          wickets: { $sum: { $cond: ["$isWicket", 1, 0] } },
          legalBalls: { $sum: { $cond: ["$isLegal", 1, 0] } },
        },
      },
    ]);
    if (!agg.length) {
      return { battingTeam: match.battingTeam, runs: 0, wickets: 0, overs: "0.0", runRate: 0 };
    }
    const { runs, wickets, legalBalls } = agg[0];
    return {
      battingTeam: match.battingTeam,
      innings: match.currentInnings,
      runs,
      wickets,
      overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      runRate: legalBalls === 0 ? 0 : Number((runs / (legalBalls / 6)).toFixed(2)),
    };
  }

  return null;
}

function buildTemplateAnswer(intent, facts) {
  if (intent === "top_scorer" && facts.topScorer) {
    const t = facts.topScorer;
    return `${t.batter} is the top scorer with ${t.runs} runs off ${t.balls} balls (${t.fours} fours, ${t.sixes} sixes).`;
  }
  if (intent === "top_bowler" && facts.topBowler) {
    const b = facts.topBowler;
    return `${b.bowler} is the leading bowler with ${b.wickets} wicket(s) for ${b.runsConceded} runs in ${b.overs} overs.`;
  }
  if (intent === "last_over") {
    return `In over ${facts.over}, ${facts.runs} run(s) were scored and ${facts.wickets} wicket(s) fell across ${facts.deliveries} delivery(ies).`;
  }
  if (intent === "wickets_list") {
    if (!facts.totalWickets) return "No wickets have fallen in this innings yet.";
    const summary = facts.wickets
      .map((w) => `${w.batter} (${w.wicketType}, b ${w.bowler} at ${w.over})`)
      .join(", ");
    return `${facts.totalWickets} wicket(s) have fallen: ${summary}.`;
  }
  if (intent === "score_summary") {
    return `${facts.battingTeam} are ${facts.runs}/${facts.wickets} in ${facts.overs} overs (run rate ${facts.runRate}).`;
  }
  return "I can only answer using recorded match data.";
}

async function answerQuestion(match, question) {
  const intent = detectIntent(question);
  if (intent === "unsupported") {
    return {
      answer:
        "I can only answer questions using the recorded ball-by-ball data for this match (score, run rate, top scorer, top bowler, wickets, and recent over). The stored data cannot answer that question.",
      refused: true,
      intent,
    };
  }

  const facts = await extractFacts(match, intent);
  if (!facts) {
    return {
      answer: "There is not enough recorded ball-by-ball data yet to answer that question.",
      refused: true,
      intent,
    };
  }

  const fallback = buildTemplateAnswer(intent, facts);
  const { systemPrompt, userPrompt } = buildAskMatchPrompt({
    question,
    facts,
    matchContext: {
      title: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      battingTeam: match.battingTeam,
      bowlingTeam: match.bowlingTeam,
      innings: match.currentInnings,
      oversLimit: match.oversLimit,
      status: match.status,
    },
  });
  const llmAnswer = await generateText({
    systemPrompt,
    userPrompt,
    temperature: 0,
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 3500,
  });

  if (llmAnswer && passesNumericVerification(llmAnswer, facts)) {
    return { answer: llmAnswer, refused: false, intent };
  }

  return { answer: fallback, refused: false, intent };
}

async function askMatchQuestion(matchId, question) {
  const match = await Match.findById(matchId).lean();
  if (!match) {
    throw AppError.notFound("Match not found");
  }
  return answerQuestion(match, question);
}

module.exports = {
  answerQuestion,
  askMatchQuestion,
  detectIntent,
  passesNumericVerification,
};
