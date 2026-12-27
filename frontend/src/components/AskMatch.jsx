// Grounded Ask-the-Match AI Q&A with Voice input (Web Speech API) (M6b + Bonus)
import { useRef, useState } from "react";
import { askApi } from "../api/client";

const SUGGESTIONS = [
  "Who is the top scorer?",
  "Who is the top bowler?",
  "What is the current score?",
  "How many runs in the last over?",
  "Will it rain tomorrow?",
];

function getSpeechRecognitionCtor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export default function AskMatch({ matchId }) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const recognitionRef = useRef(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  async function submitQuestion(qText, speakReply = false) {
    const trimmed = qText.trim();
    if (!trimmed || !matchId || loading) return;

    setLoading(true);
    setError(null);
    setQuestion("");

    try {
      const data = await askApi.ask(matchId, trimmed);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          question: trimmed,
          answer: data.answer,
          refused: Boolean(data.refused),
          intent: data.intent,
        },
        ...prev,
      ]);

      if (speakReply && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(data.answer));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function toggleVoice() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRecognition = getSpeechRecognitionCtor();
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        submitQuestion(transcript, true);
      }
    };
    recognition.onerror = () => {
      setError("Could not capture voice input. Please try typing or allow microphone access.");
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setError(null);
    setListening(true);
    recognition.start();
  }

  return (
    <section className="panel" aria-label="Ask the match AI">
      <div className="panel-header">
        <h2>Ask the Match</h2>
        <span className="panel-hint">Grounded in live data</span>
      </div>

      <div className="chip-suggestions" aria-label="Suggested questions">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="suggestion-chip"
            onClick={() => submitQuestion(s)}
            disabled={loading}
          >
            {s}
          </button>
        ))}
      </div>

      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          type="text"
          maxLength={300}
          placeholder="Ask about score, top scorer, wickets..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={loading}
        />
        {speechSupported && (
          <button
            type="button"
            className={`secondary-btn ${listening ? "voice-active" : ""}`}
            onClick={toggleVoice}
            disabled={loading}
            aria-label={listening ? "Stop voice input" : "Ask by voice"}
            title="Voice Ask the Match"
          >
            {listening ? "Listening..." : "Mic"}
          </button>
        )}
        <button type="submit" className="primary-btn" disabled={loading || !question.trim()}>
          {loading ? "..." : "Ask"}
        </button>
      </form>

      {error && (
        <p role="alert" className="inline-feedback inline-feedback--error">
          {error}
        </p>
      )}

      {history.length === 0 ? (
        <div className="state-box">
          Ask anything backed by recorded ball data. Off-topic questions are safely refused.
        </div>
      ) : (
        <ul className="qa-list">
          {history.map((item) => (
            <li key={item.id} className="qa-card">
              <p className="qa-q">{item.question}</p>
              <p className="qa-a">{item.answer}</p>
              <div className="qa-tags">
                <span className={`status-pill ${item.refused ? "status-pill--refused" : "status-pill--scored"}`}>
                  {item.refused ? "Refused (no data)" : "Grounded"}
                </span>
                {item.intent && <span className="intent-tag">{item.intent}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
