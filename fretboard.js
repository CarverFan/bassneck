const MATERIALS = {
  rosewood: { base: '#5b3a29', grain: [0.16, 0.07, 0.03], baseFrequency: '0.9 0.035', seed: 3 },
  maple:    { base: '#e8d3a0', grain: [0.55, 0.42, 0.22], baseFrequency: '0.75 0.03', seed: 7 },
  ebony:    { base: '#1c1a18', grain: [0.35, 0.32, 0.30], baseFrequency: '1.1 0.05', seed: 11 },
};

const VIEWBOX_W = 1200;
const NUT_X = 60;
const NECK_END_X = 1150;
const NECK_LENGTH = NECK_END_X - NUT_X;
// The last drawn fret is never the bridge, so the "full scale length" (nut to bridge) used
// by the spacing formula is longer than our visible neck. Solve for the scale length that
// puts FRET_COUNT exactly at NECK_END_X, so the last fret lands flush with the visible edge
// while every fret in between keeps physically-accurate relative spacing.
const FULL_SCALE_LENGTH = NECK_LENGTH / (1 - 1 / Math.pow(2, FRET_COUNT / 12));
const STRING_TOP = 50;
const STRING_BOTTOM = 250;
// The wood, nut, and frets all end flush at these edges — no wood should show past them.
const NECK_MARGIN = 20;
const NECK_TOP = STRING_TOP - NECK_MARGIN;
const NECK_BOTTOM = STRING_BOTTOM + NECK_MARGIN;
const OPEN_NOTE_X = 25;
const INLAY_FRETS = { 3: 1, 5: 1, 7: 1, 9: 1, 12: 2, 15: 1, 17: 1, 19: 1 };

// Real fret spacing: each fret is 1/12th of an octave closer to the bridge.
function fretX(n) {
  if (n === 0) return NUT_X;
  return NUT_X + FULL_SCALE_LENGTH * (1 - 1 / Math.pow(2, n / 12));
}

// Notes are drawn in the middle of the fret space (where a finger lands), not on the wire.
function fretCenterX(fret) {
  return fret === 0 ? OPEN_NOTE_X : (fretX(fret - 1) + fretX(fret)) / 2;
}

// index 0 = lowest string, drawn at the bottom; highest string at top (tab convention).
function stringY(stringIndex, stringCount) {
  if (stringCount === 1) return (STRING_TOP + STRING_BOTTOM) / 2;
  const spacing = (STRING_BOTTOM - STRING_TOP) / (stringCount - 1);
  return STRING_BOTTOM - stringIndex * spacing;
}

function stringWidth(stringIndex, stringCount) {
  if (stringCount === 1) return 4;
  const t = stringIndex / (stringCount - 1);
  return 6 - t * 4;
}

function buildDefs() {
  const materialDefs = Object.entries(MATERIALS).map(([name, m]) => `
    <filter id="grain-${name}" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="${m.baseFrequency}" numOctaves="2" seed="${m.seed}" result="noise"/>
      <feColorMatrix in="noise" type="matrix" result="grain" values="
        0 0 0 0 ${m.grain[0]}
        0 0 0 0 ${m.grain[1]}
        0 0 0 0 ${m.grain[2]}
        0.09 0.09 0.09 0 0"/>
      <feComposite in="grain" in2="SourceGraphic" operator="over"/>
    </filter>
  `).join('');

  return `
    <defs>
      ${materialDefs}
      <linearGradient id="string-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="${STRING_TOP - 10}" x2="0" y2="${STRING_BOTTOM + 10}">
        <stop offset="0%" stop-color="#f2f2f2"/>
        <stop offset="45%" stop-color="#bfbfbf"/>
        <stop offset="55%" stop-color="#9a9a9a"/>
        <stop offset="100%" stop-color="#e8e8e8"/>
      </linearGradient>
      <linearGradient id="fret-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="${NECK_TOP}" x2="0" y2="${NECK_BOTTOM}">
        <stop offset="0%" stop-color="#f5f5f5"/>
        <stop offset="50%" stop-color="#b0b0b0"/>
        <stop offset="100%" stop-color="#e0e0e0"/>
      </linearGradient>
    </defs>
  `;
}

// Full rebuild — called only when string count or material changes.
function renderFretboard(svgEl, state) {
  const bodyY = NECK_TOP;
  const bodyH = NECK_BOTTOM - NECK_TOP;
  const material = MATERIALS[state.material];

  const fretLines = [];
  for (let f = 1; f <= FRET_COUNT; f++) {
    const x = fretX(f).toFixed(2);
    fretLines.push(`<line x1="${x}" y1="${NECK_TOP}" x2="${x}" y2="${NECK_BOTTOM}" stroke="url(#fret-gradient)" stroke-width="4"/>`);
  }

  const inlays = [];
  const centerY = (STRING_TOP + STRING_BOTTOM) / 2;
  for (const [fretStr, count] of Object.entries(INLAY_FRETS)) {
    const x = fretCenterX(Number(fretStr)).toFixed(2);
    if (count === 1) {
      inlays.push(`<circle cx="${x}" cy="${centerY}" r="6" fill="#f2ead8" opacity="0.85"/>`);
    } else {
      inlays.push(`<circle cx="${x}" cy="${centerY - 25}" r="6" fill="#f2ead8" opacity="0.85"/>`);
      inlays.push(`<circle cx="${x}" cy="${centerY + 25}" r="6" fill="#f2ead8" opacity="0.85"/>`);
    }
  }

  const strings = [];
  const overlayMarkers = [];
  for (let s = 0; s < state.strings; s++) {
    const y = stringY(s, state.strings);
    const w = stringWidth(s, state.strings);
    strings.push(`<line x1="${NUT_X}" y1="${y.toFixed(2)}" x2="${NECK_END_X}" y2="${y.toFixed(2)}" stroke="url(#string-gradient)" stroke-width="${w.toFixed(2)}" stroke-linecap="round"/>`);
    for (let f = 0; f <= FRET_COUNT; f++) {
      const x = fretCenterX(f).toFixed(2);
      const name = midiToPitchClassName(state.positions[s][f].midi);
      overlayMarkers.push(`
        <g class="note-marker" data-string="${s}" data-fret="${f}">
          <circle class="note-dot" cx="${x}" cy="${y.toFixed(2)}" r="12"></circle>
          <text class="note-label" x="${x}" y="${y.toFixed(2)}" dy="0.35em" text-anchor="middle">${name}</text>
        </g>
      `);
    }
  }

  svgEl.innerHTML = `
    ${buildDefs()}
    <g id="neck-root">
      <rect x="0" y="${bodyY}" width="${VIEWBOX_W}" height="${bodyH}" fill="${material.base}" filter="url(#grain-${state.material})"/>
      <rect x="${NUT_X - 10}" y="${NECK_TOP}" width="10" height="${NECK_BOTTOM - NECK_TOP}" fill="#f2ead8"/>
      ${fretLines.join('')}
      ${inlays.join('')}
      ${strings.join('')}
      <g id="overlay-layer">${overlayMarkers.join('')}</g>
    </g>
  `;

  applyOrientation(svgEl, state);
}

// Cheap update — called on key/mode/playback changes, no markup rebuild.
function updateOverlay(svgEl, state) {
  const activeKey = state.hasActiveNote ? state.sequence[state.seqIndex] : null;
  svgEl.querySelectorAll('.note-marker').forEach(marker => {
    const s = Number(marker.dataset.string);
    const f = Number(marker.dataset.fret);
    const cell = state.overlay[s][f];
    marker.classList.toggle('in-mode', cell.inMode);
    marker.classList.toggle('is-root', cell.inMode && cell.isRoot);
    marker.classList.toggle('active', !!activeKey && activeKey.stringIndex === s && activeKey.fret === f);
  });
}

function applyOrientation(svgEl, state) {
  svgEl.classList.toggle('mirrored', state.orientation === 'right');
}
