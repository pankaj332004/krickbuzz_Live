// Admin-only ball simulation & Create New Match controls (enforced server-side with 403 for fans)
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

export default function AdminControls({ matchId, onMatchCreated }) {
  const { isAdmin } = useAuth();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newId, setNewId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [teamA, setTeamA] = useState("CSK");
  const [teamB, setTeamB] = useState("MI");
  const [oversLimit, setOversLimit] = useState(5);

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

  async function handleCreateMatch(e) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const res = await matchApi.create({
        id: newId.trim().toLowerCase(),
        title: newTitle.trim(),
        teamA: teamA.trim().toUpperCase(),
        teamB: teamB.trim().toUpperCase(),
        oversLimit: Number(oversLimit),
      });
      setStatus({
        type: "success",
        text: `Created match "${res.match.title}" (${res.match.id})!`,
      });
      setNewId("");
      setNewTitle("");
      setShowCreate(false);
      onMatchCreated?.(res.match);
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
        <div className="admin-header-actions">
          <button
            type="button"
            className="chip-btn"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            {showCreate ? "Close Form" : "+ New Match"}
          </button>
          <span className="admin-badge">ADMIN</span>
        </div>
      </div>

      {showCreate && (
        <form className="create-match-form" onSubmit={handleCreateMatch}>
          <div className="predict-row">
            <label htmlFor="new-match-id">
              Match Slug ID
              <input
                id="new-match-id"
                type="text"
                required
                pattern="[a-z0-9-]+"
                placeholder="ipl-final"
                value={newId}
                onChange={(e) => setNewId(e.target.value)}
              />
            </label>
            <label htmlFor="new-match-overs">
              Overs (1–20)
              <input
                id="new-match-overs"
                type="number"
                min={1}
                max={20}
                required
                value={oversLimit}
                onChange={(e) => setOversLimit(Number(e.target.value))}
              />
            </label>
          </div>
          <label htmlFor="new-match-title">
            Title
            <input
              id="new-match-title"
              type="text"
              required
              placeholder="Chennai vs Mumbai — Qualifier"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </label>
          <div className="predict-row">
            <label htmlFor="new-match-teama">
              Team A
              <input
                id="new-match-teama"
                type="text"
                required
                maxLength={10}
                value={teamA}
                onChange={(e) => setTeamA(e.target.value)}
              />
            </label>
            <label htmlFor="new-match-teamb">
              Team B
              <input
                id="new-match-teamb"
                type="text"
                required
                maxLength={10}
                value={teamB}
                onChange={(e) => setTeamB(e.target.value)}
              />
            </label>
          </div>
          <button type="submit" className="primary-btn" disabled={busy}>
            {busy ? "Creating..." : "Create Live Match"}
          </button>
        </form>
      )}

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
