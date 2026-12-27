// Full Cricbuzz-style Scorecard: Batting, Bowling, Fall of Wickets & Manhattan Over Chart
import { useEffect, useState } from "react";
import { matchApi } from "../api/client";

export default function ScorecardTab({ matchId, lastSeq, fallbackBalls = [] }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;

    matchApi
      .getScorecard(matchId)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchId, lastSeq]);

  if (loading && !data) {
    return (
      <section className="panel" aria-label="Full scorecard">
        <div className="state-box">Loading full scorecard...</div>
      </section>
    );
  }

  if (error && !data) {
    return (
      <section className="panel" aria-label="Full scorecard">
        <div className="state-box state-box--error" role="alert">
          {error}
        </div>
      </section>
    );
  }

  const batting = data?.batting || [];
  const bowling = data?.bowling || [];
  const fow = data?.fallOfWickets || [];
  const overs = data?.oversBreakdown || [];
  const maxOverRuns = Math.max(10, ...overs.map((o) => o.runs));

  return (
    <section className="panel scorecard-tab" aria-label="Full scorecard">
      <div className="panel-header">
        <h2>
          Scorecard · {data?.battingTeam || "IND"} (Inn {data?.innings || 1})
        </h2>
        <span className="panel-count">
          {data?.scoreboard?.runs ?? 0}/{data?.scoreboard?.wickets ?? 0} ({data?.scoreboard?.overs || "0.0"})
        </span>
      </div>

      {/* Manhattan Over-by-Over Run Chart */}
      {overs.length > 0 && (
        <div className="manhattan-box" aria-label="Runs per over chart">
          <div className="manhattan-title">Runs per Over (Manhattan)</div>
          <div className="manhattan-bars">
            {overs.map((ov) => {
              const barPx = Math.max(8, Math.round((ov.runs / maxOverRuns) * 78));
              return (
                <div key={ov.over} className="manhattan-col" title={`Over ${ov.over}: ${ov.runs} runs, ${ov.wickets} wicket(s)`}>
                  <span className="manhattan-val">{ov.runs}</span>
                  <div className="manhattan-track">
                    <div className="manhattan-bar" style={{ height: `${barPx}px` }}>
                      {ov.wickets > 0 && (
                        <span className="manhattan-wicket" title={`${ov.wickets} wicket(s)`}>
                          W{ov.wickets > 1 ? ov.wickets : ""}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="manhattan-lbl">O{ov.over}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Batting Table */}
      <h3 className="sub-heading">Batting</h3>
      {batting.length === 0 ? (
        <p className="muted-text">No batting records yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="lb-table">
            <thead>
              <tr>
                <th>Batter</th>
                <th>R</th>
                <th>B</th>
                <th>4s</th>
                <th>6s</th>
                <th>SR</th>
              </tr>
            </thead>
            <tbody>
              {batting.map((b) => (
                <tr key={b.batter}>
                  <td>
                    <strong>{b.batter}</strong>
                    <span className="dismissal-sub">{b.dismissalText}</span>
                  </td>
                  <td className="lb-pts">{b.runs}</td>
                  <td>{b.balls}</td>
                  <td>{b.fours}</td>
                  <td>{b.sixes}</td>
                  <td>{b.strikeRate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Bowling Table */}
      <h3 className="sub-heading">Bowling</h3>
      {bowling.length === 0 ? (
        <p className="muted-text">No bowling records yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="lb-table">
            <thead>
              <tr>
                <th>Bowler</th>
                <th>O</th>
                <th>R</th>
                <th>W</th>
                <th>Econ</th>
              </tr>
            </thead>
            <tbody>
              {bowling.map((bw) => (
                <tr key={bw.bowler}>
                  <td><strong>{bw.bowler}</strong></td>
                  <td>{bw.overs}</td>
                  <td>{bw.runs}</td>
                  <td className="lb-pts">{bw.wickets}</td>
                  <td>{bw.economy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Fall of Wickets */}
      {fow.length > 0 && (
        <div className="fow-box">
          <h3 className="sub-heading">Fall of Wickets</h3>
          <div className="fow-list">
            {fow.map((w) => (
              <span key={w.wicketNum} className="fow-chip">
                {w.wicketNum}-{w.score} ({w.batter}, {w.over} ov)
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
