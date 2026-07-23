let audioCtx = null;
let activeVoice = null; // { osc, gain } — only one note ever rings at a time
let droneVoices = null; // { oscs, masterGain } — sustained root/3rd/5th pad, independent of activeVoice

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

// A sustained root/3rd/5th chord that rings continuously underneath the practiced
// notes, so a player can hear their mode/scale against its tonal center rather than
// in isolation. Runs on its own oscillators/gain, entirely independent of the
// single-voice activeVoice used by playNote, so the two layer without interrupting
// each other.
function startDrone(midiNotes) {
  const ctx = getAudioContext();
  stopDrone();

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;

  const masterGain = ctx.createGain();
  const now = ctx.currentTime;
  masterGain.gain.setValueAtTime(0, now);
  masterGain.gain.linearRampToValueAtTime(0.28, now + 0.8); // slow pad-like fade-in

  const oscs = midiNotes.map(midi => {
    const osc = ctx.createOscillator();
    // Triangle, not sine: a pure sine at these low bass-register pitches (~80-150Hz)
    // has no harmonic overtones, so it's barely audible on speakers that roll off below
    // ~150Hz — triangle's odd harmonics give small/laptop speakers something to reproduce.
    osc.type = 'triangle';
    osc.frequency.value = midiToFrequency(midi);
    osc.connect(filter);
    osc.start(now);
    return osc;
  });

  filter.connect(masterGain);
  masterGain.connect(ctx.destination);

  droneVoices = { oscs, masterGain };
}

// Re-tunes the already-ringing drone (key/mode/scale changed) without a restart click —
// each oscillator glides to its new pitch.
function updateDrone(midiNotes) {
  if (!droneVoices) return;
  if (droneVoices.oscs.length !== midiNotes.length) {
    startDrone(midiNotes);
    return;
  }
  const now = audioCtx.currentTime;
  droneVoices.oscs.forEach((osc, i) => {
    osc.frequency.setTargetAtTime(midiToFrequency(midiNotes[i]), now, 0.05);
  });
}

function stopDrone() {
  if (!droneVoices || !audioCtx) {
    droneVoices = null;
    return;
  }
  const { oscs, masterGain } = droneVoices;
  const now = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setValueAtTime(masterGain.gain.value, now);
  masterGain.gain.linearRampToValueAtTime(0, now + 0.3);
  oscs.forEach(osc => osc.stop(now + 0.35));
  droneVoices = null;
}

function isDroneOn() {
  return !!droneVoices;
}
