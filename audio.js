let audioCtx = null;
let activeVoice = null; // { osc, gain } — only one note ever rings at a time

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

// Ramps any still-ringing voice to silence before it's discarded — avoids clicks
// when notes are stopped early by a rapid speed/key/mode change.
function stopAllNotes() {
  if (!activeVoice || !audioCtx) return;
  const { osc, gain } = activeVoice;
  const now = audioCtx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + 0.02);
  osc.stop(now + 0.03);
  activeVoice = null;
}

function playNote(midi, durationMs) {
  const ctx = getAudioContext();
  stopAllNotes();

  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = midiToFrequency(midi);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2000;

  const gain = ctx.createGain();
  const now = ctx.currentTime;
  const duration = Math.max(durationMs / 1000, 0.05);
  const attack = 0.005;
  const releaseStart = Math.max(attack, duration - 0.03);

  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.6, now + attack);
  gain.gain.setValueAtTime(0.6, now + releaseStart);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);

  activeVoice = { osc, gain };
  osc.onended = () => {
    if (activeVoice && activeVoice.osc === osc) activeVoice = null;
  };
}
