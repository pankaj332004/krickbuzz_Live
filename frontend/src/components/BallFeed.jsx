// Ball-by-ball live feed with async AI commentary updates (M2, M6a)

function getBadge(ball) {
  if (ball.isWicket) return { label: "W", cls: "wicket" };
  if (ball.runs?.extraType === "wide") return { label: "WD", cls: "extra" };
  if (ball.runs?.extraType === "noball") return { label: "NB", cls: "extra" };
  const total = ball.runs?.total ?? 0;
  if (total === 6) return { label: "6", cls: "six" };
  if (total === 4) return { label: "4", cls: "four" };
  if (total === 0) return { label: "0", cls: "dot" };
  return { label: String(total), cls: "run" };
}

function formatOverNotation(ball) {
  const overBase = Math.max(0, (ball.over || 1) - 1);
  return `${overBase}.${ball.ballInOver ?? 0}`;
}

export default function BallFeed({ balls, newestSeq, loading }) {
  const ordered = [...balls].reverse(); // Newest delivery at top

  return (
    <section className="panel" aria-label="Ball-by-ball commentary">
      <div className="panel-header">
        <h2>Ball-by-Ball</h2>
        <span className="panel-count">{balls.length} deliveries</span>
      </div>

      {loading ? (
        <div className="state-box">Loading deliveries...</div>
      ) : ordered.length === 0 ? (
        <div className="state-box">No deliveries yet. Waiting for the simulator...</div>
      ) : (
        <ul className="ball-feed-list">
          {ordered.map((ball) => {
            const badge = getBadge(ball);
            const isFresh = ball.seq === newestSeq;
            return (
              <li
                key={ball.seq}
                className={`ball-row ${isFresh ? "ball-row--fresh" : ""}`}
              >
                <div className="ball-left">
                  <span className="ball-over">{formatOverNotation(ball)}</span>
                  <span className={`ball-badge ball-chip--${badge.cls}`}>{badge.label}</span>
                </div>
                <div className="ball-body">
                  <div className="ball-heading">
                    <span>
                      <strong>{ball.bowler}</strong> to <strong>{ball.batter}</strong>
                    </span>
                    <span className="ball-seq">#{ball.seq}</span>
                  </div>
                  <p className="ball-commentary">
                    {ball.commentary ? (
                      ball.commentary
                    ) : (
                      <span className="commentary-pending">Generating AI commentary...</span>
                    )}
                  </p>
                  {ball.scoreboard && (
                    <span className="ball-score-tag">
                      Score: {ball.scoreboard.runs}/{ball.scoreboard.wickets} ({ball.scoreboard.overs})
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
