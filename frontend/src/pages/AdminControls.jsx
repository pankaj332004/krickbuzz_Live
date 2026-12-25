// Admin-only ball simulation controls (enforced server-side with 403 for fans)
import { useState } from "react";
import { matchApi } from "../api/client";
import { useAuth } from "../context/contextAuth";

const QUICK_EVENTS = [
  { label: "Dot", event: { batterRuns: 0, isLegal: true } },
  { label: "4", event: { batterRuns: 4, isLegal: true } },
  { label: "6", event: { batterRuns: 6, isLegal: true } },
  { label: "Wide", event: { batterRuns: 0, extras: 1, extraType: "wide", isLegal: false } },
  { label: "No-Ball", event: { batterRuns: 1, extras: 1, extraType: "noball", isLegal: false } },
  { label: "Wicket", event: { batterRuns: 0, isLegal: true, isWicket: true, wicketType: "caught" } },
];

export default function AdminControls({ matchId }) {
  const { isAdmin } = useAuth();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  if (!isAdmin) return null;

  async function trigger(payload, label) {
    setBusy(true);
    setStatus(null);
    try {
      const res = await matchApi.simulate(matchId, payload);
      setStatus({
        type: "success",
        text: `Simulated ${label} → ${res.scoreboard.runs}/${res.scoreboard.wickets} (${res.scoreboard.overs})`,
      });
    } catch (err) {
      setStatus({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel admin-panel" aria-label="Admin simulation controls">
      <div className="panel-header">
        <h2>Admin Controls</h2>
        <span className="admin-badge">ADMIN ONLY</span>
      </div>

      <div className="admin-row">
        <button
          type="button"
          className="secondary-btn"
          disabled={busy}
          onClick={() => trigger({ count: 1 }, "1 ball")}
        >
          +1 Ball
        </button>
        <button
          type="button"
          className="secondary-btn"
          disabled={busy}
          onClick={() => trigger({ count: 2 }, "2 balls")}
        >
          +2 Balls
        </button>
        <button
          type="button"
          className="secondary-btn"
          disabled={busy}
          onClick={() => trigger({ count: 6 }, "1 over (6)")}
        >
          +1 Over
        </button>
      </div>

      <div className="admin-row">
        {QUICK_EVENTS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="chip-btn"
            disabled={busy}
            onClick={() => trigger({ count: 1, event: item.event }, item.label)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {status && (
        <p
          role={status.type === "error" ? "alert" : "status"}
          className={`inline-feedback inline-feedback--${status.type}`}
        >
          {status.text}
        </p>
      )}
    </section>
  );
}
