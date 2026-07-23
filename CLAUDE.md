# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the app

```bash
python3 server.py
```

Then open http://localhost:8080 in a browser. No dependencies to install — `server.py` only uses the Python standard library.

## What this project does

Bass Neck is an interactive fretboard trainer for bass players: it renders a bass neck (fretboard only — no body or headstock) and overlays the notes of a chosen mode across it, so a player can see (and hear) where each mode of a key lives on the neck. It supports 4/5/6-string configurations, standard and drop tunings, three wood finishes, and a left/right orientation flip (player's view vs. tutor's/audience view). A playback feature auto-cycles through all 7 modes of the selected key at a user-controlled speed, synthesizing each note's pitch via the Web Audio API.

There is no persistence or backend — all state lives in the in-memory `state` object in `app.js` and resets on page reload.

## File structure and load order

Plain global `<script>` tags (no ES modules, no build step), loaded in dependency order from `index.html`:

1. `music-theory.js` — pure data/functions, no DOM access.
2. `fretboard.js` — SVG rendering, depends on `music-theory.js` constants (`FRET_COUNT`).
3. `audio.js` — Web Audio playback, depends on `music-theory.js`'s `midiToFrequency`.
4. `app.js` — state, event wiring, sequencer; ties the above together and reads the DOM.

## Music theory model (`music-theory.js`)

- `NOTE_NAMES` — the 12 pitch classes starting at C.
- `MODES` / `MODE_ORDER` — interval patterns for the 7 modes of the major scale, in Ionian→Locrian cycling order (this is the order both the mode selector and autoplay cycle through).
- `MODE_COMMON_NAMES` — the traditional scale name shown in brackets next to the mode name in the status heading (`E Ionian (Major)`, `C Aeolian (Natural Minor)`, `G Mixolydian (Dominant)`); modes without a distinct common name (Dorian, Phrygian, Lydian, Locrian) just repeat the mode name.
- `SCALES` / `SCALE_ORDER` — a second, independent interval-pattern list (Major Scale, Minor Pentatonic, Major Pentatonic, Natural Minor, Blues Scale) selectable via the Modes/Scales toggle (`state.patternType`, `'modes'` or `'scales'`) in the Scale panel. It deliberately overlaps `MODES` in content (Major Scale = Ionian, Natural Minor = Aeolian) — Modes and Scales are two separate browsing lists sharing the UI, not a merged one. `app.js` keeps independent selection indices per list (`state.modeIndex`, `state.scaleIndex`) so switching the toggle preserves each list's last selection; `currentPatternList`/`currentPatternIndex`/`currentPatternName`/`currentIntervals` in `app.js` are the accessors the rest of the app uses instead of branching on `patternType` directly.
- `TUNINGS[stringCount]` — a `Standard` and a `Drop` (or in one 5-string case, `Tenor`) preset per string count, note arrays low-to-high string.
- Note names use scientific pitch notation (`E1`, `B0`, `C3`, ...) with the C4=MIDI 60 convention; `noteNameToMidi`/`midiToFrequency` convert to MIDI and then A440 frequency.
- `buildFretboardPositions` computes a `[string][fret]` grid of `{midi, pitchClass}`. `computeOverlay(positions, rootNote, intervals, octaveLimit)` annotates a parallel grid with `inMode`/`isRoot` for a given key + interval pattern (from either `MODES` or `SCALES`). `octaveLimit` (`state.octaveLimit`, the "Octaves" toggle in the Range panel: `0` = Full/no limit, `1`, or `2`) restricts which occurrences count: when set, it finds the lowest-MIDI occurrence of the root anywhere on the neck and only marks `inMode`/`isRoot` true within `[that root, that root + octaveLimit*12]` — so "1 Oct" shows one full octave starting at the lowest playable root, not every octave of the pattern across the whole neck. `buildModeSequence(positions, overlay, positionStep)` flattens the in-mode cells into a **position-major** ordered array — not a raw sweep of the fretboard. `POSITION_SPAN = 4` (one fret per fretting-hand finger); position N puts the index finger on fret N and sweeps every string for notes within frets `[N, N+3]` before advancing to position `N + positionStep` (position 1 also includes the open string, fret 0). This mirrors how a bassist actually practices — moving up the neck by position, playing across the strings at each position — rather than sliding one string through its whole range before moving to the next string. This ordering drives both autoplay and manual note-stepping in `app.js`; with an octave limit set, cells outside the range are simply never `inMode`, so they're skipped automatically.
- `positionStep` is user-controlled (the "Steps" toggle in the Range panel, `state.positionStep`, wired in `app.js`): `1` walks every position (1,2,3,...) with heavy overlap between neighbors — most notes recur several times as the hand shifts one fret at a time, a deliberate position-shifting drill. `4` lands positions back-to-back with no overlap (1,5,9,...), each fret played exactly once, for a quicker survey of the whole neck.

## Rendering (`fretboard.js`)

`renderFretboard(svgEl, state)` does a full SVG rebuild and is called whenever **string count, tuning, or material** changes — tuning is included because it's what determines which note-name letter is drawn at each fret (see below), not just which frets light up. `updateOverlay(svgEl, state)` is the cheap path — it only toggles CSS classes (`in-mode`, `is-root`, `active`) on the fixed set of `.note-marker` groups already in the DOM, and is what runs on every key/mode/playback tick, keeping those fast and flicker-free.

Each fretboard cell is a `<g class="note-marker">` containing a `.note-dot` circle and a `.note-label` text element showing that position's note name (`midiToPitchClassName`, computed once at rebuild time from `state.positions`, independent of the current key/mode overlay). The label only becomes visible via `.in-mode` opacity, same as the dot.

Orientation (player's view vs. tutor's view) is **not** a markup rebuild: everything visible lives inside one `<g id="neck-root">`, and flipping is a single CSS class toggle (`svg.mirrored #neck-root { transform: rotate(180deg) }`) applied by `applyOrientation`. It's a true 180° rotation (equivalent to `scale(-1,-1)`), not just a horizontal mirror — the nut moves to the other side *and* the string order flips top-to-bottom, matching how the neck would actually look if you physically spun it around. Text glyphs would otherwise render upside-down under that rotation, so `.note-label` carries its own counter `rotate(180deg)` (via `transform-box: fill-box`, rotating around its own center) when `svg.mirrored` is active — the parent rotation repositions the label, the child's opposite rotation cancels only the spin, leaving the letters upright in their rotated position.

The wood body, nut, and all frets share the same vertical extent (`NECK_TOP`/`NECK_BOTTOM`, `STRING_TOP`/`STRING_BOTTOM` ± `NECK_MARGIN`) — there is deliberately no extra wood showing past the nut/fret edges.

Wood material is an SVG filter per material (`feTurbulence` + `feColorMatrix` for a grain-tint layer, composited over the base fill) — swapping material only changes which filter/fill the single fretboard `<rect>` references.

The neck spans `FRET_COUNT = 20` frets (`music-theory.js`). Fret spacing follows the real formula (`fretX(n) = nutX + scaleLength * (1 - 1/2^(n/12))`), not even spacing; `FULL_SCALE_LENGTH` is solved so fret 20 (not fret 12, and not the true bridge, which is never drawn) lands flush with `NECK_END_X`. Inlay dots sit at the standard bass positions: single dots at 3/5/7/9/15/17/19, double dot at 12.

## Audio (`audio.js`)

A single `AudioContext` is created lazily and resumed on first user gesture (Play, a manual note-step button, or the Drone toggle), per browser autoplay policy — `playNote`/`startDrone`/`getAudioContext` must only be called from within a user-initiated event handler. Only one voice ever rings at a time for the practiced notes: `playNote` calls `stopAllNotes` first, which ramps any currently-playing oscillator's gain to zero and stops it, avoiding clicks/overlap when notes change rapidly (e.g. a fast playback speed or a control changed mid-note).

The drone (`startDrone`/`updateDrone`/`stopDrone`/`isDroneOn`) is a second, independent audio path — its own oscillators and gain node, untouched by `stopAllNotes` — so it can sustain continuously underneath note playback/stepping without the two interrupting each other. It's a root/3rd/5th triad (`getDroneMidiNotes` in `music-theory.js`) fading in/out over ~0.3–0.8s rather than snapping, and re-tuning in place (`osc.frequency.setTargetAtTime`, no restart) when the key or mode/scale changes while it's on, so switching keys with the drone active glides rather than clicks.

## Playback/sequencer (`app.js`)

The sequencer is a self-rescheduling `setTimeout` loop (`stepForward`), not `requestAnimationFrame` — it advances at musical tempo (`state.speed` notes/sec), re-reading `state.speed` each cycle so the speed slider takes effect immediately without restarting. What happens when the current pattern's sequence is exhausted depends on `state.loopPattern` (the "At End" toggle — Continue/Loop — in the Playback panel): `false` (Continue, the default) rolls into the next mode/scale in the active list (`MODE_ORDER` or `SCALE_ORDER`, per `state.patternType`) and rebuilds the overlay/sequence for it; `true` (Loop) just resets `seqIndex` to 0 and replays the same pattern, for a player who wants to drill one mode/scale on repeat. If the user changes key/tuning/mode/string-count while playing, `restartSequencer` cancels the pending timeout and resumes immediately from note 0 of the updated sequence, so audio and the visual overlay never desync.

`state.droneOn` (the Drone toggle in the Playback panel) plays a sustained root/3rd/5th chord in the current key/mode/scale, independent of note playback/stepping, so a player can hear the pattern against its tonal center instead of in isolation. `syncDrone()` is the single entry point — called after every theory change (`onTheoryChange`) — that starts, re-tunes, or stops it as appropriate; it does not touch `state.sequence`/`seqIndex` and is unaffected by Play/Pause.
