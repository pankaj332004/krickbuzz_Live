// Live prediction leaderboard with page pagination (M4)
import { useCallback, useEffect, useState } from "react";
import { predictionApi } from "../api/client";

const PAGE_LIMIT = 10;

export default function Leaderboard({ matchId, liveLeaderboardEvent }) {
  const [entries, setEntries] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
    hasMore: false,
    hasPrev: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadPage = useCallback(
    async (pageNum) => {
      if (!matchId) return;
      setLoading(true);
      setError(null);
      try {
        const data = await predictionApi.getLeaderboard(matchId, {
          page: pageNum,
          limit: PAGE_LIMIT,
        });
        setEntries(data.leaderboard || []);
        if (data.pagination) setPagination(data.pagination);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [matchId]
  );

  useEffect(() => {
    loadPage(1);
  }, [loadPage]);

  // Refresh active page whenever WS pushes a newly scored over
  useEffect(() => {
    if (liveLeaderboardEvent) {
      loadPage(pagination.page);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveLeaderboardEvent]);

  return (
    <section className="panel" aria-label="Leaderboard">
      <div className="panel-header">
        <h2>Leaderboard</h2>
        <span className="panel-count">{pagination.total} fans ranked</span>
      </div>

      {error ? (
        <div className="state-box state-box--error" role="alert">
          {error}
        </div>
      ) : loading ? (
        <div className="state-box">Loading rankings...</div>
      ) : entries.length === 0 ? (
        <div className="state-box">
          No scored predictions yet. Complete an over to see rankings!
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="lb-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Fan</th>
                  <th>Pts</th>
                  <th>Exact</th>
                  <th>Near</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((row) => (
                  <tr key={row.userId}>
                    <td className="lb-rank">{row.rank}</td>
                    <td>{row.name}</td>
                    <td className="lb-pts">{row.points}</td>
                    <td>{row.exactHits}</td>
                    <td>{row.adjacentHits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="pager">
              <button
                type="button"
                className="secondary-btn"
                disabled={!pagination.hasPrev}
                onClick={() => loadPage(pagination.page - 1)}
              >
                Prev
              </button>
              <span className="pager-info">
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <button
                type="button"
                className="secondary-btn"
                disabled={!pagination.hasMore}
                onClick={() => loadPage(pagination.page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
