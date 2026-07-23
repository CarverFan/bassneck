const state = {
  strings: 4,
  material: 'rosewood',
  tuningKey: 'Standard (E-A-D-G)',
  orientation: 'left',
  rootNote: 'E',
  patternType: 'modes',
  modeIndex: 0,
  scaleIndex: 0,
  octaveLimit: 0,
  positionStep: 1,
  loopPattern: false,
  droneOn: false,
  speed: 3,
  isPlaying: false,
  hasActiveNote: false,
  positions: null,
  overlay: null,
  sequence: [],
  seqIndex: 0,
  timerId: null,
};

const svgEl = document.getElementById('neck-svg');
const elStrings = document.getElementById('control-strings');
const elTuning = document.getElementById('control-tuning');
const elMaterial = document.getElementById('control-material');
const orientationBtns = document.querySelectorAll('#control-orientation .toggle-btn');
const elKey = document.getElementById('control-key');
const patternTypeBtns = document.querySelectorAll('#control-pattern-type .toggle-btn');
const elMode = document.getElementById('control-mode');
const elModeLabel = document.getElementById('control-mode-label');
const octaveRangeBtns = document.querySelectorAll('#control-octave-range .toggle-btn');
const positionStepBtns = document.querySelectorAll('#control-position-step .toggle-btn');
const loopModeBtns = document.querySelectorAll('#control-loop-mode .toggle-btn');
const droneBtns = document.querySelectorAll('#control-drone .toggle-btn');
const btnPrevMode = document.getElementById('btn-prev-mode');
const btnNextMode = document.getElementById('btn-next-mode');
const btnPrevNote = document.getElementById('btn-prev-note');
const btnNextNote = document.getElementById('btn-next-note');
const btnPlayPause = document.getElementById('btn-play-pause');
const elSpeed = document.getElementById('control-speed');
const elSpeedValue = document.getElementById('speed-value');
const statusHeading = document.getElementById('status-heading');

function populateKeySelect() {
  elKey.innerHTML = NOTE_NAMES.map(n => `<option value="${n}">${n}</option>`).join('');
  elKey.value = state.rootNote;
}

// Modes and Scales are two independent, switchable pattern lists sharing one dropdown —
// these helpers keep the rest of the app agnostic to which list is currently active.
function currentPatternList() {
  return state.patternType === 'modes' ? MODE_ORDER : SCALE_ORDER;
}

function currentPatternIndex() {
  return state.patternType === 'modes' ? state.modeIndex : state.scaleIndex;
}

function setPatternIndex(i) {
  if (state.patternType === 'modes') state.modeIndex = i;
  else state.scaleIndex = i;
}

function currentPatternName() {
  return currentPatternList()[currentPatternIndex()];
}

function currentIntervals() {
  return state.patternType === 'modes' ? MODES[currentPatternName()] : SCALES[currentPatternName()];
}

function populatePatternSelect() {
  const list = currentPatternList();
  elMode.innerHTML = list.map((name, i) => `<option value="${i}">${name}</option>`).join('');
  elMode.value = currentPatternIndex();
  const label = state.patternType === 'modes' ? 'Mode' : 'Scale';
  elModeLabel.textContent = label;
  btnPrevMode.innerHTML = `&larr; ${label}`;
  btnNextMode.innerHTML = `${label} &rarr;`;
}

function populateTuningSelect() {
  const names = Object.keys(TUNINGS[state.strings]);
  elTuning.innerHTML = names.map(n => `<option value="${n}">${n}</option>`).join('');
  if (!names.includes(state.tuningKey)) {
    state.tuningKey = names[0];
  }
  elTuning.value = state.tuningKey;
}

function recomputeTheory() {
  const openMidi = openStringMidiArray(TUNINGS[state.strings][state.tuningKey]);
  state.positions = buildFretboardPositions(openMidi, FRET_COUNT);
  state.overlay = computeOverlay(state.positions, state.rootNote, currentIntervals(), state.octaveLimit);
  state.sequence = buildModeSequence(state.positions, state.overlay, state.positionStep);
  state.seqIndex = 0;
  state.hasActiveNote = false;
}

function updateStatusHeading() {
  const patternName = currentPatternName();
  const commonName = state.patternType === 'modes' ? ` (${MODE_COMMON_NAMES[patternName]})` : '';
  const rangeSuffix = state.octaveLimit ? ` · ${state.octaveLimit} octave${state.octaveLimit > 1 ? 's' : ''}` : '';
  statusHeading.textContent = `${state.rootNote} ${patternName}${commonName}${rangeSuffix}`;
}

// Keeps the drone chord (if on) matching the current key/mode-or-scale — starts it fresh
// the first time it's switched on, re-tunes it in place on every subsequent theory change.
function syncDrone() {
  if (!state.droneOn) {
    stopDrone();
    return;
  }
  const midiNotes = getDroneMidiNotes(state.rootNote, currentIntervals());
  if (isDroneOn()) {
    updateDrone(midiNotes);
  } else {
    startDrone(midiNotes);
  }
}

function onStructuralChange() {
  recomputeTheory();
  renderFretboard(svgEl, state);
  updateOverlay(svgEl, state);
  updateStatusHeading();
  if (state.isPlaying) restartSequencer();
}

function onTheoryChange() {
  recomputeTheory();
  updateOverlay(svgEl, state);
  updateStatusHeading();
  syncDrone();
  if (state.isPlaying) restartSequencer();
}

// ── Control wiring ──────────────────────────────────────────────────────
elStrings.addEventListener('change', () => {
  state.strings = Number(elStrings.value);
  populateTuningSelect();
  onStructuralChange();
});

elMaterial.addEventListener('change', () => {
  state.material = elMaterial.value;
  onStructuralChange();
});

elTuning.addEventListener('change', () => {
  state.tuningKey = elTuning.value;
  onStructuralChange(); // note names per fret depend on tuning, so labels need a rebuild
});

elKey.addEventListener('change', () => {
  state.rootNote = elKey.value;
  onTheoryChange();
});

elMode.addEventListener('change', () => {
  setPatternIndex(Number(elMode.value));
  onTheoryChange();
});

patternTypeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (state.patternType === btn.dataset.type) return;
    state.patternType = btn.dataset.type;
    patternTypeBtns.forEach(b => b.classList.toggle('active', b === btn));
    populatePatternSelect();
    onTheoryChange();
  });
});

octaveRangeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    state.octaveLimit = Number(btn.dataset.octaves);
    octaveRangeBtns.forEach(b => b.classList.toggle('active', b === btn));
    onTheoryChange();
  });
});

orientationBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    state.orientation = btn.dataset.orientation;
    orientationBtns.forEach(b => b.classList.toggle('active', b === btn));
    applyOrientation(svgEl, state);
  });
});

positionStepBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    state.positionStep = Number(btn.dataset.step);
    positionStepBtns.forEach(b => b.classList.toggle('active', b === btn));
    onTheoryChange();
  });
});

loopModeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    state.loopPattern = btn.dataset.loop === 'loop';
    loopModeBtns.forEach(b => b.classList.toggle('active', b === btn));
  });
});

droneBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    state.droneOn = btn.dataset.drone === 'on';
    droneBtns.forEach(b => b.classList.toggle('active', b === btn));
    syncDrone(); // click is itself the user gesture that unlocks audio playback
  });
});

btnPrevMode.addEventListener('click', () => {
  const list = currentPatternList();
  const idx = (currentPatternIndex() - 1 + list.length) % list.length;
  setPatternIndex(idx);
  elMode.value = idx;
  onTheoryChange();
});

btnNextMode.addEventListener('click', () => {
  const list = currentPatternList();
  const idx = (currentPatternIndex() + 1) % list.length;
  setPatternIndex(idx);
  elMode.value = idx;
  onTheoryChange();
});

btnPrevNote.addEventListener('click', () => stepNote(-1));
btnNextNote.addEventListener('click', () => stepNote(1));

function stepNote(direction) {
  if (state.sequence.length === 0) return;
  state.seqIndex = (state.seqIndex + direction + state.sequence.length) % state.sequence.length;
  state.hasActiveNote = true;
  updateOverlay(svgEl, state);
  playNote(state.sequence[state.seqIndex].midi, 1000 / state.speed);
}

elSpeed.addEventListener('input', () => {
  state.speed = Number(elSpeed.value);
  elSpeedValue.textContent = `${state.speed.toFixed(1)} / s`;
});

btnPlayPause.addEventListener('click', () => {
  if (state.isPlaying) {
    stopPlayback();
  } else {
    startPlayback();
  }
});

// ── Sequencer ────────────────────────────────────────────────────────────
function startPlayback() {
  if (state.sequence.length === 0) return;
  state.isPlaying = true;
  btnPlayPause.textContent = 'Pause';
  stepForward();
}

function stepForward() {
  state.seqIndex++;
  if (state.seqIndex >= state.sequence.length) {
    if (state.loopPattern) {
      // "Loop" — replay the same mode/scale from note 0 instead of advancing.
      state.seqIndex = 0;
    } else {
      const list = currentPatternList();
      const idx = (currentPatternIndex() + 1) % list.length;
      setPatternIndex(idx);
      recomputeTheory(); // rebuilds sequence for the new pattern and resets seqIndex to 0
      elMode.value = idx;
      updateStatusHeading();
    }
  }
  if (state.sequence.length === 0) {
    stopPlayback();
    return;
  }
  state.hasActiveNote = true;
  updateOverlay(svgEl, state);
  const note = state.sequence[state.seqIndex];
  const intervalMs = 1000 / state.speed;
  playNote(note.midi, intervalMs * 0.85); // slightly short of the interval, avoids overlap
  if (state.isPlaying) {
    state.timerId = setTimeout(stepForward, intervalMs);
  }
}

function stopPlayback() {
  clearTimeout(state.timerId);
  state.timerId = null;
  state.isPlaying = false;
  state.hasActiveNote = false;
  btnPlayPause.textContent = 'Play';
  stopAllNotes();
  updateOverlay(svgEl, state);
}

// Used when key/mode/tuning/strings change mid-playback so audio/visuals stay in sync.
function restartSequencer() {
  if (!state.isPlaying) return;
  clearTimeout(state.timerId);
  state.seqIndex = -1;
  stepForward();
}

// ── Init ─────────────────────────────────────────────────────────────────
function init() {
  populateKeySelect();
  populatePatternSelect();
  populateTuningSelect();
  elStrings.value = state.strings;
  elMaterial.value = state.material;
  elSpeed.value = state.speed;
  elSpeedValue.textContent = `${state.speed.toFixed(1)} / s`;

  recomputeTheory();
  renderFretboard(svgEl, state);
  updateOverlay(svgEl, state);
  updateStatusHeading();
}

init();
