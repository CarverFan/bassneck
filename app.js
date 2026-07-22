const state = {
  strings: 4,
  material: 'rosewood',
  tuningKey: 'Standard (E-A-D-G)',
  orientation: 'left',
  rootNote: 'E',
  modeIndex: 0,
  positionStep: 1,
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
const elMode = document.getElementById('control-mode');
const positionStepBtns = document.querySelectorAll('#control-position-step .toggle-btn');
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

function populateModeSelect() {
  elMode.innerHTML = MODE_ORDER.map((m, i) => `<option value="${i}">${m}</option>`).join('');
  elMode.value = state.modeIndex;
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
  state.overlay = computeModeOverlay(state.positions, state.rootNote, MODE_ORDER[state.modeIndex]);
  state.sequence = buildModeSequence(state.positions, state.overlay, state.positionStep);
  state.seqIndex = 0;
  state.hasActiveNote = false;
}

function updateStatusHeading() {
  const modeName = MODE_ORDER[state.modeIndex];
  statusHeading.textContent = `${state.rootNote} ${modeName} (${MODE_COMMON_NAMES[modeName]})`;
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
  state.modeIndex = Number(elMode.value);
  onTheoryChange();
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

btnPrevMode.addEventListener('click', () => {
  state.modeIndex = (state.modeIndex - 1 + MODE_ORDER.length) % MODE_ORDER.length;
  elMode.value = state.modeIndex;
  onTheoryChange();
});

btnNextMode.addEventListener('click', () => {
  state.modeIndex = (state.modeIndex + 1) % MODE_ORDER.length;
  elMode.value = state.modeIndex;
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
    state.modeIndex = (state.modeIndex + 1) % MODE_ORDER.length;
    recomputeTheory(); // rebuilds sequence for the new mode and resets seqIndex to 0
    elMode.value = state.modeIndex;
    updateStatusHeading();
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
  populateModeSelect();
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
