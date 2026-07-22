const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const MODES = {
  Ionian:     [0, 2, 4, 5, 7, 9, 11],
  Dorian:     [0, 2, 3, 5, 7, 9, 10],
  Phrygian:   [0, 1, 3, 5, 7, 8, 10],
  Lydian:     [0, 2, 4, 6, 7, 9, 11],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  Aeolian:    [0, 2, 3, 5, 7, 8, 10],
  Locrian:    [0, 1, 3, 5, 6, 8, 10],
};
const MODE_ORDER = Object.keys(MODES);

// Traditional scale name for each mode, shown alongside the mode name in the UI.
// Modes with no distinct common name just repeat the mode name.
const MODE_COMMON_NAMES = {
  Ionian:     'Major',
  Dorian:     'Dorian',
  Phrygian:   'Phrygian',
  Lydian:     'Lydian',
  Mixolydian: 'Dominant',
  Aeolian:    'Natural Minor',
  Locrian:    'Locrian',
};

const FRET_COUNT = 20;

// Arrays are low-to-high string order (index 0 = lowest/thickest string).
const TUNINGS = {
  4: {
    'Standard (E-A-D-G)': ['E1', 'A1', 'D2', 'G2'],
    'Drop D (D-A-D-G)':   ['D1', 'A1', 'D2', 'G2'],
  },
  5: {
    'Standard (B-E-A-D-G)': ['B0', 'E1', 'A1', 'D2', 'G2'],
    'Drop A (A-E-A-D-G)':   ['A0', 'E1', 'A1', 'D2', 'G2'],
    'Tenor (E-A-D-G-C)':    ['E1', 'A1', 'D2', 'G2', 'C3'],
  },
  6: {
    'Standard (B-E-A-D-G-C)': ['B0', 'E1', 'A1', 'D2', 'G2', 'C3'],
    'Drop A (A-E-A-D-G-C)':   ['A0', 'E1', 'A1', 'D2', 'G2', 'C3'],
  },
};

// Scientific pitch notation, C4 = MIDI 60 (Roland/Yamaha convention).
function noteNameToMidi(name) {
  const match = /^([A-G]#?)(-?\d+)$/.exec(name);
  if (!match) throw new Error(`Invalid note name: ${name}`);
  const [, letter, octaveStr] = match;
  const octave = parseInt(octaveStr, 10);
  return (octave + 1) * 12 + NOTE_NAMES.indexOf(letter);
}

function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function midiToPitchClass(midi) {
  return ((midi % 12) + 12) % 12;
}

function midiToPitchClassName(midi) {
  return NOTE_NAMES[midiToPitchClass(midi)];
}

function openStringMidiArray(tuningNoteNames) {
  return tuningNoteNames.map(noteNameToMidi);
}

function buildFretboardPositions(openMidiArray, fretCount) {
  return openMidiArray.map((openMidi, stringIndex) => {
    const frets = [];
    for (let fret = 0; fret <= fretCount; fret++) {
      const midi = openMidi + fret;
      frets.push({ stringIndex, fret, midi, pitchClass: midiToPitchClass(midi) });
    }
    return frets;
  });
}

function getModePitchClasses(rootNote, modeName) {
  const rootIndex = NOTE_NAMES.indexOf(rootNote);
  return new Set(MODES[modeName].map(interval => (rootIndex + interval) % 12));
}

function computeModeOverlay(positions, rootNote, modeName) {
  const rootIndex = NOTE_NAMES.indexOf(rootNote);
  const pitchClasses = getModePitchClasses(rootNote, modeName);
  return positions.map(stringFrets =>
    stringFrets.map(pos => ({
      inMode: pitchClasses.has(pos.pitchClass),
      isRoot: pos.pitchClass === rootIndex,
    }))
  );
}

// One fret per fretting-hand finger (index, middle, ring, pinky).
const POSITION_SPAN = 4;

// Ordered the way a bassist actually practices a scale: by fretting-hand position,
// not by string. Position N puts the index finger on fret N (position 1 also picks up
// the open string, since it needs no fretting hand at all); within a position the notes
// are swept across every string before the hand shifts up to position N + positionStep.
//
// positionStep controls how far the hand moves between positions:
//   1 -> every position (1,2,3,...), heavy overlap between neighbors — a position-shifting
//        drill where most notes recur several times as the hand walks up one fret at a time.
//   4 -> positions land back-to-back with no overlap (1,5,9,...), each fret played once —
//        a quicker survey of the whole neck.
function buildModeSequence(positions, overlay, positionStep = 1) {
  const stringCount = positions.length;
  const fretCount = positions[0].length - 1;
  const lastPosition = fretCount - POSITION_SPAN + 1;
  const sequence = [];

  for (let pos = 1; pos <= lastPosition; pos += positionStep) {
    const frets = [];
    if (pos === 1) frets.push(0);
    for (let f = pos; f < pos + POSITION_SPAN; f++) frets.push(f);

    for (let s = 0; s < stringCount; s++) {
      for (const f of frets) {
        if (overlay[s][f].inMode) {
          sequence.push({ stringIndex: s, fret: f, midi: positions[s][f].midi, position: pos });
        }
      }
    }
  }
  return sequence;
}
