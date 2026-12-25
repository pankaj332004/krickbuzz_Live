// Live scoreboard: runs, wickets, overs (legal balls only), run rate, recent balls, innings summary (G2)

function formatBallChip(ball) {
  if (!ball) return { label: "·", tone: "dot" };
  if (ball.isWicket) return { label: "W", tone: "wicket" };
  if (ball.runs?.extraType === "wide") return { label: `${ball.runs.total}wd`, tone: "extra" };
  if (ball.runs?.extraType === "noball") return { label: `${ball.runs.total}nb`, tone: "extra" };
  const total = ball.runs?.total ?? 0;
  if (total === 6) return { label: "6", tone: "six" };
  if (total === 4) return { label: "4", tone: "four" };
  if (total === 0) return { label: "•", tone: "dot" };
  return { label: String(total), tone: "run" };
}

export default function Scoreboard({ match, scoreboard, recentBalls, summaries }) {
  const latest = recentBalls[recentBalls.length - 1] || null;
  const recentStrip = recentBalls.slice(-8);
  const latestSummary = summaries && summaries.length > 0 ? summaries[summaries.length - 1] : null;

  return (
    <section className="scoreboard-card" aria-label="Live scoreboard">
      <div className="scoreboard-top">
        <div>
          <p className="match-title">{match?.title || "Live Cricket Match"}</p>
          <div className="match-meta">
            <span className="innings-pill">
              Innings {match?.currentInnings || 1} · {match?.oversLimit || 5}-over format
            </span>
            <span className="loop-pill">Cycle #{match?.loopCount || 1}</span>
          </div>
        </div>
        <div className="teams-badge" aria-label="Match teams">
          <span className="team-active">{match?.battingTeam || "IND"}</span>
          <span className="vs">vs</span>
          <span>{match?.bowlingTeam || "AUS"}</span>
        </div>
      </div>

      <div className="score-main" aria-live="polite" aria-atomic="true">
        <div className="score-figures">
          <span className="score-runs">
            {scoreboard?.runs ?? 0}/{scoreboard?.wickets ?? 0}
          </span>
          <span className="score-overs">({scoreboard?.overs || "0.0"} ov)</span>
        </div>
        <div className="score-rate">
          <span className="rate-label">CRR</span>
          <span className="rate-value">{Number(scoreboard?.runRate || 0).toFixed(2)}</span>
        </div>
      </div>

      {latest && (
        <div className="crease-row">
          <span>
            <strong>Bat:</strong> {latest.batter}
            {latest.nonStriker ? ` · ${latest.nonStriker}` : ""}
          </span>
          <span>
            <strong>Bowl:</strong> {latest.bowler}
          </span>
        </div>
      )}

      <div className="recent-strip" aria-label="Recent deliveries">
        <span className="strip-label">Recent</span>
        <div className="chip-list">
          {recentStrip.length === 0 ? (
            <span className="muted-text">Waiting for first ball...</span>
          ) : (
            recentStrip.map((b) => {
              const chip = formatBallChip(b);
              return (
                <span
                  key={b.seq}
                  className={`ball-chip ball-chip--${chip.tone}`}
                  title={`Seq #${b.seq}: ${b.batter} vs ${b.bowler}`}
                >
                  {chip.label}
                </span>
              );
            })
          )}
        </div>
      </div>

      {latestSummary && (
        <div className="summary-banner" role="region" aria-label={`Innings ${latestSummary.innings} summary`}>
          <div className="summary-title">
            Innings {latestSummary.innings} Highlights (AI Summary)
          </div>
          <p className="summary-lead">{latestSummary.summaryText}</p>
          <ul className="summary-list">
            {(latestSummary.highlights || []).map((line, idx) => (
              <li key={idx}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
