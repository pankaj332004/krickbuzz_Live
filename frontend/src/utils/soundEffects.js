// Zero-dependency Web Audio API synthesizer for live cricket events
let audioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, durationSec, type = "sine", delaySec = 0, gainVal = 0.08) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(gainVal, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec);
}

export function playBallSound(ball) {
  if (!ball) return;
  if (ball.isWicket) {
    // Dramatic descending wicket chord
    playTone(520, 0.14, "sawtooth", 0, 0.07);
    playTone(340, 0.22, "sawtooth", 0.11, 0.07);
    return;
  }
  const runs = ball.runs?.batter ?? 0;
  if (runs === 6) {
    // Rising 3-note stadium fanfare
    playTone(523.25, 0.11, "triangle", 0, 0.09);
    playTone(659.25, 0.11, "triangle", 0.09, 0.09);
    playTone(783.99, 0.22, "triangle", 0.18, 0.1);
  } else if (runs === 4) {
    playTone(523.25, 0.1, "triangle", 0, 0.07);
    playTone(659.25, 0.15, "triangle", 0.08, 0.08);
  }
}
