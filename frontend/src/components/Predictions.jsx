// Next-over run bucket predictions (0-5, 6-10, 11+) with locking & scoring display (M4)
import { useEffect, useState } from "react";
import { predictionApi } from "../api/client";
import { useAuth } from "../context/contextAuth";

const BUCKETS = [
  { id: "0-5", label: "0–5 runs", hint: "Tight over" },
  { id: "6-10", label: "6–10 runs", hint: "Balanced" },
  { id: "11+", label: "11+ runs", hint: "Big over" },
];

export default function Predictions({ match, onRequireAuth, lockedSignal, leaderboardSignal }) {
  const { isAuthenticated } = useAuth();
  const [innings, setInnings] = useState(match?.currentInnings || 1);
  const [over, setOver] = useState(match?.nextPredictableOver || 2);
  const [bucket, setBucket] = useState("6-10");
  const [myPredictions, setMyPredictions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: "success" | "error", text }

  useEffect(() => {
    if (match?.currentInnings) {
      setInnings(match.currentInnings);
    }
    if (match?.nextPredictableOver) {
      setOver(match.nextPredictableOver);
    }
  }, [match?.currentInnings, match?.nextPredictableOver]);

  useEffect(() => {
    if (!isAuthenticated || !match?.id) {
      setMyPredictions([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    predictionApi
      .getMine(match.id)
      .then((data) => {
        if (!cancelled) setMyPredictions(data.predictions || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, match?.id, lockedSignal, leaderboardSignal]);

  async function handleSubmit(e) {
    e.preventDefault();
    setFeedback(null);

    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }

    setSubmitting(true);
    try {
      const data = await predictionApi.submit(match.id, {
        innings: Number(innings),
        over: Number(over),
        bucket,
      });
      setMyPredictions((prev) => [...prev, data.prediction]);
      setFeedback({
        type: "success",
        text: `Locked in "${bucket}" for Innings ${innings}, Over ${over}!`,
      });
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel" aria-label="Over predictions">
      <div className="panel-header">
        <h2>Predict the Over</h2>
        <span className="panel-hint">10 pts exact · 3 pts adjacent</span>
      </div>

      <form className="predict-form" onSubmit={handleSubmit}>
        <div className="predict-row">
          <label htmlFor="pred-innings">
            Innings
            <select
              id="pred-innings"
              value={innings}
              onChange={(e) => setInnings(Number(e.target.value))}
            >
              <option value={1}>Innings 1</option>
              <option value={2}>Innings 2</option>
            </select>
          </label>

          <label htmlFor="pred-over">
            Over (1–{match?.oversLimit || 5})
            <input
              id="pred-over"
              type="number"
              min={1}
              max={match?.oversLimit || 5}
              value={over}
              onChange={(e) => setOver(Number(e.target.value))}
              required
            />
          </label>
        </div>

        <fieldset className="bucket-group">
          <legend>Runs in this over</legend>
          <div className="bucket-grid">
            {BUCKETS.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`bucket-btn ${bucket === b.id ? "bucket-btn--active" : ""}`}
                onClick={() => setBucket(b.id)}
                aria-pressed={bucket === b.id}
              >
                <strong>{b.label}</strong>
                <span>{b.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {feedback && (
          <p
            role={feedback.type === "error" ? "alert" : "status"}
            className={`inline-feedback inline-feedback--${feedback.type}`}
          >
            {feedback.text}
          </p>
        )}

        <button type="submit" className="primary-btn" disabled={submitting}>
          {isAuthenticated
            ? submitting
              ? "Submitting..."
              : `Submit Prediction (${bucket})`
            : "Log in to Predict"}
        </button>
      </form>

      <div className="my-predictions">
        <h3>Your Picks (This Cycle)</h3>
        {!isAuthenticated ? (
          <p className="muted-text">Sign in to track your predictions and earn points.</p>
        ) : loading ? (
          <p className="muted-text">Loading picks...</p>
        ) : myPredictions.length === 0 ? (
          <p className="muted-text">No predictions submitted yet.</p>
        ) : (
          <ul className="picks-list">
            {myPredictions.map((p) => (
              <li key={p.id} className="pick-row">
                <div>
                  <strong>
                    Inn {p.innings} · Over {p.over}
                  </strong>
                  <span className="pick-bucket">Pick: {p.bucket}</span>
                </div>
                <div className="pick-status">
                  <span className={`status-pill status-pill--${p.status}`}>{p.status}</span>
                  {p.status === "scored" && (
                    <span className="pick-pts">
                      {p.actualRuns} runs · +{p.pointsAwarded} pts
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
