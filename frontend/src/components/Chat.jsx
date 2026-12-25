// Realtime fan chat with backward cursor pagination, rate-limit (429), and AI moderation (422) (M5)
import { useEffect, useRef, useState } from "react";
import { chatApi } from "../api/client";
import { useAuth } from "../context/contextAuth";

export default function Chat({ matchId, incomingMessage, onRequireAuth }) {
  const { isAuthenticated, user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [pagination, setPagination] = useState({ hasMore: false, nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    setLoading(true);
    chatApi
      .getMessages(matchId, { limit: 30 })
      .then((data) => {
        if (!cancelled) {
          setMessages(data.messages || []);
          setPagination(data.pagination || { hasMore: false, nextCursor: null });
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
  }, [matchId]);

  useEffect(() => {
    if (!incomingMessage) return;
    setMessages((prev) => {
      if (prev.some((m) => m.id === incomingMessage.id)) return prev;
      return [...prev, incomingMessage];
    });
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [incomingMessage]);

  async function handleLoadOlder() {
    if (!pagination.hasMore || !pagination.nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const data = await chatApi.getMessages(matchId, {
        before: pagination.nextCursor,
        limit: 30,
      });
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const older = (data.messages || []).filter((m) => !existingIds.has(m.id));
        return [...older, ...prev];
      });
      setPagination(data.pagination || { hasMore: false, nextCursor: null });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleSend(e) {
    e.preventDefault();
    setError(null);

    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      const data = await chatApi.sendMessage(matchId, trimmed);
      setText("");
      if (data?.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
        );
        bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    } catch (err) {
      if (err.status === 422) {
        setError(`Blocked by AI moderation (${err.reason || "abusive content"}).`);
      } else if (err.status === 429) {
        setError("Rate limit: max 5 messages per 10 seconds. Please slow down.");
      } else {
        setError(err.message);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel chat-panel" aria-label="Fan chat">
      <div className="panel-header">
        <h2>Fan Chat</h2>
        <span className="panel-hint">AI moderated · 5 / 10s</span>
      </div>

      <div className="chat-scroll" aria-live="polite">
        {pagination.hasMore && (
          <button
            type="button"
            className="load-older-btn"
            onClick={handleLoadOlder}
            disabled={loadingOlder}
          >
            {loadingOlder ? "Loading..." : "Load older messages"}
          </button>
        )}

        {loading ? (
          <div className="state-box">Loading chat...</div>
        ) : messages.length === 0 ? (
          <div className="state-box">No messages yet. Cheer your team!</div>
        ) : (
          <ul className="chat-list">
            {messages.map((m) => {
              const isMine = user?.id && m.userId === user.id;
              return (
                <li key={m.id} className={`chat-item ${isMine ? "chat-item--mine" : ""}`}>
                  <div className="chat-meta">
                    <strong>{m.userName}</strong>
                    <span>
                      {m.createdAt
                        ? new Date(m.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </span>
                  </div>
                  <p>{m.text}</p>
                </li>
              );
            })}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <p role="alert" className="inline-feedback inline-feedback--error">
          {error}
        </p>
      )}

      <form className="chat-form" onSubmit={handleSend}>
        <label htmlFor="chat-input" className="sr-only">
          Send a message
        </label>
        <input
          id="chat-input"
          type="text"
          maxLength={500}
          placeholder={isAuthenticated ? "Say something about the match..." : "Log in to chat..."}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={sending}
        />
        <button type="submit" className="primary-btn" disabled={sending || (isAuthenticated && !text.trim())}>
          {isAuthenticated ? (sending ? "..." : "Send") : "Log In"}
        </button>
      </form>
      <div className="char-count">{text.length}/500</div>
    </section>
  );
}
