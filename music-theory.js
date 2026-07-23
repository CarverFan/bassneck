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

// A second, independent pattern list alongside MODES — selectable via the Modes/Scales
// toggle in the UI (state.patternType). Major Scale/Natural Minor duplicate Ionian/Aeolian's
// interval content on purpose: browsing "Scales" is a separate, pentatonic/blues-inclusive
// list from browsing "Modes", not a merge of the two.
const SCALES = {
  'Major Scale':      [0, 2, 4, 5, 7, 9, 11],
  'Minor Pentatonic':  [0, 3, 5, 7, 10],
  'Major Pentatonic':  [0, 2, 4, 7, 9],
  'Natural Minor':     [0, 2, 3, 5, 7, 8, 10],
  'Blues Scale':       [0, 3, 5, 6, 7, 10],
};
const SCALE_ORDER = Object.keys(SCALES);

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

// Picks whichever 3rd (3 or 4 semitones) and 5th (6, 7, or 8 semitones) actually appear
// in a mode/scale's interval set, so the drone chord's quality matches that pattern's
// real color — e.g. Ionian/Major Scale yields a major triad, Aeolian/Natural Minor a
// minor triad, Locrian a diminished triad — rather than always forcing a major chord.
// The perfect 5th wins if the set has both it and a b5/#5 (e.g. Blues Scale has both 6
// and 7): the b5 there is a passing "blue" note, not the chord's harmonic 5th.
function getTriadIntervals(intervals) {
  const third = intervals.find(iv => iv === 3 || iv === 4) ?? 4;
  const fifth = intervals.includes(7) ? 7 : (intervals.find(iv => iv === 6 || iv === 8) ?? 7);
  return [0, third, fifth];
}

// MIDI notes for the drone: a root/3rd/5th triad built on rootNote at baseOctave.
function getDroneMidiNotes(rootNote, intervals, baseOctave = 2) {
  const rootMidi = noteNameToMidi(`${rootNote}${baseOctave}`);
  return getTriadIntervals(intervals).map(iv => rootMidi + iv);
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

function getPitchClasses(rootNote, intervals) {
  const rootIndex = NOTE_NAMES.indexOf(rootNote);
  return new Set(intervals.map(interval => (rootIndex + interval) % 12));
}

// octaveLimit (falsy = no limit, or 1/2) restricts inMode/isRoot to the first N octaves
// above the lowest occurrence of the root on the neck — e.g. "1 octave" starts at the
// lowest fretted/open root and stops an octave above it, not just the low string's root.
function computeOverlay(positions, rootNote, intervals, octaveLimit) {
  const rootIndex = NOTE_NAMES.indexOf(rootNote);
  const pitchClasses = getPitchClasses(rootNote, intervals);
  let rangeStart = -Infinity;
  let rangeEnd = Infinity;
  if (octaveLimit) {
    const rootMidis = positions.flat()
      .filter(pos => pos.pitchClass === rootIndex)
      .map(pos => pos.midi);
    rangeStart = Math.min(...rootMidis);
    rangeEnd = rangeStart + octaveLimit * 12;
  }
  return positions.map(stringFrets =>
    stringFrets.map(pos => {
      const inRange = pos.midi >= rangeStart && pos.midi <= rangeEnd;
      return {
        inMode: inRange && pitchClasses.has(pos.pitchClass),
        isRoot: inRange && pos.pitchClass === rootIndex,
      };
    })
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
