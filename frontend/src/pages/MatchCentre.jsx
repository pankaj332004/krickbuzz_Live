// Main mobile-first match centre orchestrating REST hydration + live WebSocket updates
import { useCallback, useEffect, useState } from "react";
import { matchApi } from "../api/client";
import { useMatchSocket } from "../hooks/useMatchSocket";
import { playBallSound } from "../utils/soundEffects";
import Scoreboard from "../components/Scoreboard";
import BallFeed from "../components/BallFeed";
import ScorecardTab from "../components/ScorecardTab";
import Predictions from "../components/Predictions";
import Leaderboard from "../components/Leaderboard";
import Chat from "../components/Chat";
import AskMatch from "../components/AskMatch";
import AdminControls from "./AdminControls";

const TABS = [
  { id: "feed", label: "Feed" },
  { id: "scorecard", label: "Scorecard" },
  { id: "predict", label: "Predict" },
  { id: "chat", label: "Chat" },
  { id: "ask", label: "Ask AI" },
  { id: "rankings", label: "Ranks" },
];

export default function MatchCentre({
  matchId,
  wicketAlertsEnabled = false,
  soundEnabled = false,
  onMatchCreated,
  onRequireAuth,
  onSocketStatusChange,
}) {
  const [activeTab, setActiveTab] = useState("feed");
  const [match, setMatch] = useState(null);
  const [scoreboard, setScoreboard] = useState(null);
  const [winProbability, setWinProbability] = useState(null);
  const [balls, setBalls] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [newestSeq, setNewestSeq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [offlineCached, setOfflineCached] = useState(false);

  // Realtime signals forwarded to child panels
  const [incomingChat, setIncomingChat] = useState(null);
  const [lockedSignal, setLockedSignal] = useState(0);
  const [leaderboardEvent, setLeaderboardEvent] = useState(null);
  const [floatingReactions, setFloatingReactions] = useState([]);

  const refreshDetails = useCallback(async (id) => {
    const data = await matchApi.getDetails(id);
    setMatch(data.match);
    setScoreboard(data.scoreboard);
    setWinProbability(data.winProbability || null);
    setBalls(data.recentBalls || []);
    setSummaries(data.summaries || []);
    setOfflineCached(false);
    const last = data.recentBalls?.[data.recentBalls.length - 1];
    if (last?.seq) setNewestSeq(last.seq);
    try {
      localStorage.setItem(
        `krikbuzz_offline_${id}`,
        JSON.stringify({
          match: data.match,
          scoreboard: data.scoreboard,
          winProbability: data.winProbability || null,
          recentBalls: data.recentBalls || [],
          summaries: data.summaries || [],
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Initial REST hydration with offline cached fallback
  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    refreshDetails(matchId)
      .catch((err) => {
        if (cancelled) return;
        try {
          const cached = JSON.parse(localStorage.getItem(`krikbuzz_offline_${matchId}`) || "null");
          if (cached?.match) {
            setMatch(cached.match);
            setScoreboard(cached.scoreboard);
            setWinProbability(cached.winProbability || null);
            setBalls(cached.recentBalls || []);
            setSummaries(cached.summaries || []);
            setOfflineCached(true);
            return;
          }
        } catch {
          // Ignore corrupt cache
        }
        setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchId, refreshDetails]);

  const handleSocketEvent = useCallback(
    (event) => {
      if (!event || !event.type) return;

      if (event.type === "ball") {
        setBalls((prev) => {
          if (prev.some((b) => b.seq === event.seq)) return prev;
          const next = [...prev, event].sort((a, b) => a.seq - b.seq);
          return next.slice(-60);
        });
        setNewestSeq(event.seq);
        if (event.scoreboard) {
          setScoreboard(event.scoreboard);
        }
        if (soundEnabled) {
          playBallSound(event);
        }
        if (
          wicketAlertsEnabled &&
          event.isWicket &&
          typeof Notification !== "undefined" &&
          Notification.permission === "granted"
        ) {
          new Notification("WICKET on Krikbuzz Live!", {
            body: `${event.dismissedBatter || event.batter} (${event.wicketType || "out"}) — ${event.scoreboard?.runs ?? 0}/${event.scoreboard?.wickets ?? 0} (${event.scoreboard?.overs || "0.0"} ov)`,
            icon: "/icon.svg",
          });
        }
        setMatch((prev) => {
          if (!prev) return prev;
          const nextPred = Math.min(prev.oversLimit || 5, (event.over || 1) + 1);
          return {
            ...prev,
            loopCount: event.loopCount ?? prev.loopCount,
            currentInnings: event.innings ?? prev.currentInnings,
            currentOver: event.over ?? prev.currentOver,
            nextPredictableOver: nextPred,
            lastSeq: Math.max(prev.lastSeq || 0, event.seq || 0),
          };
        });
        // Keep win probability fresh in Innings 2
        if (event.innings === 2) {
          matchApi
            .getScorecard(matchId)
            .then((sc) => setWinProbability(sc.winProbability || null))
            .catch(() => {});
        } else {
          setWinProbability(null);
        }
        return;
      }

      if (event.type === "commentary") {
        setBalls((prev) =>
          prev.map((b) => (b.seq === event.seq ? { ...b, commentary: event.commentary } : b))
        );
        return;
      }

      if (event.type === "chat" && event.message) {
        setIncomingChat(event.message);
        return;
      }

      if (event.type === "prediction_locked") {
        setLockedSignal((n) => n + 1);
        return;
      }

      if (event.type === "leaderboard") {
        setLeaderboardEvent({ ...event, _ts: Date.now() });
        return;
      }

      if (event.type === "innings_summary") {
        setSummaries((prev) => {
          const filtered = prev.filter(
            (s) => !(s.loopCount === event.loopCount && s.innings === event.innings)
          );
          return [
            ...filtered,
            {
              matchId: event.matchId,
              loopCount: event.loopCount,
              innings: event.innings,
              summaryText: event.summaryText,
              highlights: event.highlights,
            },
          ].sort((a, b) => a.innings - b.innings);
        });
        return;
      }

      if (event.type === "reaction" && event.emoji) {
        const item = {
          id: event.id || `${Date.now()}-${Math.random()}`,
          emoji: event.emoji,
          leftPct: 12 + Math.floor(Math.random() * 76),
        };
        setFloatingReactions((prev) => [...prev.slice(-14), item]);
        setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
        }, 1800);
      }
    },
    [matchId, soundEnabled, wicketAlertsEnabled]
  );

  const initialSeq = match?.lastSeq || 0;
  const { connectionState, lastSeq, sendReaction } = useMatchSocket({
    matchId,
    enabled: !loading && Boolean(match),
    initialLastSeq: initialSeq,
    onEvent: handleSocketEvent,
  });

  useEffect(() => {
    onSocketStatusChange?.({ connectionState, lastSeq });
  }, [connectionState, lastSeq, onSocketStatusChange]);

  if (error) {
    return (
      <div className="state-box state-box--error" role="alert">
        Could not load match: {error}
      </div>
    );
  }

  return (
    <div className="centre-layout">
      <div className="centre-main">
        <Scoreboard
          match={match}
          scoreboard={scoreboard}
          winProbability={winProbability}
          recentBalls={balls}
          summaries={summaries}
          floatingReactions={floatingReactions}
          onSendReaction={sendReaction}
        />

        {offlineCached && (
          <div className="inline-feedback inline-feedback--success" role="status">
            Offline mode — showing last cached scorecard.
          </div>
        )}

        <AdminControls matchId={matchId} onMatchCreated={onMatchCreated} />

        {/* Mobile-first tab bar (desktop uses Feed / Scorecard toggle + sidebar) */}
        <nav className="mobile-tabs" role="tablist" aria-label="Match sections">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`tab-btn ${activeTab === tab.id ? "tab-btn--active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Desktop switcher between Live Feed & Full Scorecard */}
        <div className="desktop-main-tabs" role="tablist" aria-label="Primary match view">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab !== "scorecard"}
            className={`tab-btn ${activeTab !== "scorecard" ? "tab-btn--active" : ""}`}
            onClick={() => setActiveTab("feed")}
          >
            Ball-by-Ball Feed
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "scorecard"}
            className={`tab-btn ${activeTab === "scorecard" ? "tab-btn--active" : ""}`}
            onClick={() => setActiveTab("scorecard")}
          >
            Full Scorecard & Chart
          </button>
        </div>

        <div className={`tab-panel ${activeTab === "feed" ? "is-active" : ""} ${activeTab !== "scorecard" ? "desktop-active" : ""}`}>
          <BallFeed balls={balls} newestSeq={newestSeq} loading={loading} />
        </div>

        <div className={`tab-panel ${activeTab === "scorecard" ? "is-active desktop-active" : ""}`}>
          <ScorecardTab matchId={matchId} lastSeq={newestSeq} />
        </div>

        <div className={`tab-panel mobile-only-panel ${activeTab === "predict" ? "is-active" : ""}`}>
          <Predictions
            match={match}
            onRequireAuth={onRequireAuth}
            lockedSignal={lockedSignal}
            leaderboardSignal={leaderboardEvent?._ts}
          />
        </div>

        <div className={`tab-panel mobile-only-panel ${activeTab === "chat" ? "is-active" : ""}`}>
          <Chat
            matchId={matchId}
            incomingMessage={incomingChat}
            onRequireAuth={onRequireAuth}
          />
        </div>

        <div className={`tab-panel mobile-only-panel ${activeTab === "ask" ? "is-active" : ""}`}>
          <AskMatch matchId={matchId} />
        </div>

        <div className={`tab-panel mobile-only-panel ${activeTab === "rankings" ? "is-active" : ""}`}>
          <Leaderboard matchId={matchId} liveLeaderboardEvent={leaderboardEvent} />
        </div>
      </div>

      {/* Desktop sidebar */}
      <aside className="centre-sidebar" aria-label="Match interactions">
        <Predictions
          match={match}
          onRequireAuth={onRequireAuth}
          lockedSignal={lockedSignal}
          leaderboardSignal={leaderboardEvent?._ts}
        />
        <Chat
          matchId={matchId}
          incomingMessage={incomingChat}
          onRequireAuth={onRequireAuth}
        />
        <AskMatch matchId={matchId} />
        <Leaderboard matchId={matchId} liveLeaderboardEvent={leaderboardEvent} />
      </aside>
    </div>
  );
}
