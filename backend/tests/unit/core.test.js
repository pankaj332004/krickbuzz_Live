// Unit tests using Node's built-in test runner: `node --test tests/unit/*.test.js`
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { calculateScoreboardFromAgg } = require("../../src/services/serviceMatchEngine");
const { runsToBucket, scoreBucket } = require("../../src/services/servicePrediction");
const { keywordCheck } = require("../../src/services/serviceModeration");
const {
  detectIntent,
  passesNumericVerification,
} = require("../../src/services/serviceAskMatch");
const {
  normalizeEmail,
  normalizeName,
  revokeToken,
  isTokenRevoked,
} = require("../../src/services/serviceAuth");
const { buildFallbackCommentary } = require("../../src/services/serviceCommentary");

describe("Scoreboard math (M2)", () => {
  it("handles zero legal balls safely without NaN/Infinity", () => {
    const sb = calculateScoreboardFromAgg(0, 0, 0);
    assert.deepEqual(sb, { runs: 0, wickets: 0, overs: "0.0", legalBalls: 0, runRate: 0 });
  });

  it("formats overs from legal balls only and computes rounded run rate", () => {
    assert.equal(calculateScoreboardFromAgg(12, 0, 5).overs, "0.5");
    assert.equal(calculateScoreboardFromAgg(12, 0, 6).overs, "1.0");
    assert.deepEqual(calculateScoreboardFromAgg(32, 2, 14), {
      runs: 32,
      wickets: 2,
      overs: "2.2",
      legalBalls: 14,
      runRate: 13.71,
    });
  });
});

describe("Prediction buckets & scoring (M4)", () => {
  it("maps run totals into exact buckets", () => {
    assert.equal(runsToBucket(0), "0-5");
    assert.equal(runsToBucket(5), "0-5");
    assert.equal(runsToBucket(6), "6-10");
    assert.equal(runsToBucket(10), "6-10");
    assert.equal(runsToBucket(11), "11+");
    assert.equal(runsToBucket(24), "11+");
  });

  it("awards 10 for exact, 3 for adjacent, and 0 for two buckets away", () => {
    assert.equal(scoreBucket("0-5", 4), 10);
    assert.equal(scoreBucket("6-10", 8), 10);
    assert.equal(scoreBucket("11+", 14), 10);

    assert.equal(scoreBucket("0-5", 7), 3);
    assert.equal(scoreBucket("6-10", 3), 3);
    assert.equal(scoreBucket("6-10", 12), 3);
    assert.equal(scoreBucket("11+", 9), 3);

    assert.equal(scoreBucket("0-5", 15), 0);
    assert.equal(scoreBucket("11+", 2), 0);
  });
});

describe("Chat moderation keyword filter (M5)", () => {
  it("allows normal cricket cheering and commentary", () => {
    assert.equal(keywordCheck("What a massive six by Kohli!").allowed, true);
    assert.equal(keywordCheck("Tough over, need a wicket right now.").allowed, true);
  });

  it("blocks abusive language including leetspeak obfuscation", () => {
    assert.equal(keywordCheck("You are an idiot").allowed, false);
    assert.equal(keywordCheck("total 1d10t play").allowed, false);
  });
});

describe("Ask-the-Match intent & numeric verifier (M6b)", () => {
  it("routes supported cricket stat questions and refuses unsupported ones", () => {
    assert.equal(detectIntent("Who is the top scorer?"), "top_scorer");
    assert.equal(detectIntent("Who took the most wickets?"), "top_bowler");
    assert.equal(detectIntent("How many runs in the last over?"), "last_over");
    assert.equal(detectIntent("Which wickets have fallen?"), "wickets_list");
    assert.equal(detectIntent("What is the current score and run rate?"), "score_summary");
    assert.equal(detectIntent("Will it rain tomorrow?"), "unsupported");
    assert.equal(detectIntent("Who will win the match?"), "unsupported");
    assert.equal(detectIntent("What is Kohli's salary?"), "unsupported");
  });

  it("accepts grounded numbers and rejects hallucinated numbers", () => {
    const facts = { topScorer: { batter: "V. Kohli", runs: 32, balls: 18, fours: 4, sixes: 1 } };
    assert.equal(
      passesNumericVerification("V. Kohli leads with 32 runs off 18 balls (4 fours).", facts),
      true
    );
    assert.equal(
      passesNumericVerification("V. Kohli smashed 87 runs off 18 balls.", facts),
      false
    );
  });
});

describe("Auth normalization & revocation (M1)", () => {
  it("normalizes emails and names consistently", () => {
    assert.equal(normalizeEmail("  RaHuL@Example.COM "), "rahul@example.com");
    assert.equal(normalizeName("  Virat   Kohli  "), "Virat Kohli");
  });

  it("revokes an active token until expiry", () => {
    const fakeToken = `unit-test-token-${Date.now()}`;
    assert.equal(isTokenRevoked(fakeToken), false);
    revokeToken(fakeToken, Math.floor(Date.now() / 1000) + 60);
    assert.equal(isTokenRevoked(fakeToken), true);
  });
});

describe("Commentary fallback (M6a)", () => {
  it("builds accurate fallback lines for wicket, boundary, wide, and dot", () => {
    assert.match(
      buildFallbackCommentary({
        over: "1.2",
        batter: "R. Sharma",
        bowler: "M. Starc",
        runsBatter: 0,
        extraType: null,
        totalRuns: 0,
        isWicket: true,
        wicketType: "bowled",
        dismissedBatter: "R. Sharma",
      }),
      /WICKET.*M\. Starc.*R\. Sharma/
    );
    assert.match(
      buildFallbackCommentary({
        over: "1.3",
        batter: "V. Kohli",
        bowler: "M. Starc",
        runsBatter: 6,
        extraType: null,
        totalRuns: 6,
        isWicket: false,
      }),
      /SIX.*V\. Kohli/
    );
    assert.match(
      buildFallbackCommentary({
        over: "1.4",
        batter: "V. Kohli",
        bowler: "M. Starc",
        runsBatter: 0,
        extraType: "wide",
        totalRuns: 1,
        isWicket: false,
      }),
      /Wide.*M\. Starc/
    );
  });
});
