# Music Studio

Local, offline stereo music sketches plus a set of audio tools. No model, no
download, no key — the studio synthesises a 44.1 kHz, 16-bit **stereo** WAV in
well under a second.

## Generating a track

Open **Music Studio** in the sidebar, pick a style, a root note, a scale, a tempo,
a bar count and a seed, then press **Generate track**. **Surprise me** rolls a
full random setup; **Variation** keeps everything and bumps the seed by one.

| Style | What you get |
|---|---|
| `lofi` | Warm detuned pad with sevenths, slow bass, swung dusty beat |
| `synthwave` | Wide saw pads, driving eighth-note square bass, arpeggio, kick and hats |
| `ambient` | Slow evolving pads, no drums, long attacks, heavy reverb-free delay |
| `chiptune` | Square leads, triangle bass, 8-bit noise drums, fast delay |

Scales: `major`, `minor`, `dorian`, `pentatonic`, `minorPentatonic`.
Root notes: C, D, E, F, G, A, B and the common sharps/flats.

The same settings and seed always give the same track, so you can change one
value and compare. Every render is a 44.1 kHz, 16-bit stereo WAV saved with its
metadata under `app/music/` and served at `/music/<file>.wav`.

The header reports the real level: `analysis` holds `peak`, `peakDb`, `rms`,
`rmsDb`, `clippedSamples` and `crestDb`; `peaks` holds 160 `[min, max]` pairs used
to draw the waveform (no decoding in the browser). Chords come back with note
names, e.g. `chords: [{ bar: 1, degree: 0, notes: ["A3","C4","E4"] }, …]`.

## Sound engine

- **Stereo field** — pads, bass, arpeggio, melody and drums are panned and
  detuned per channel, with a ping-pong delay on the lead bus.
- **Voices** — sine, triangle, square, saw and noise oscillators; every note uses
  an ADSR envelope (attack, decay, sustain, release).
- **Filters** — one-pole low-pass and high-pass, per voice and as an effect.
- **Dynamics** — peak/RMS normalisation to 0.89 (~−1 dBFS), then a soft-knee
  tanh limiter above 0.9 so transients never hard-clip.
- **Rhythm** — swing on off-beat eighths, style-specific kick/hat/snare patterns
  and an arpeggio locked to the chord progression.

## MIDI export

Every track can be downloaded as a **Standard MIDI File** (`.mid`, type 0,
480 PPQ): the chord pads sustain each bar, the root note plays a bass line on
beats 1 and 3, and the top note gets an octave sparkle on beat 3. Tempo, time
signature and a track name are written too, so the file opens in any DAW or
phone MIDI player. The progression comes from the stored `chords`, so an edited
copy exports the same harmony; tracks saved before v1.17 only kept `{bar, degree}`,
so their chord tones are rebuilt from the key and scale on export.

## Audio tools

Select a track and apply, producing a **new** file (the original is untouched):

- **Trim silence** — removes leading/trailing audio below a threshold, keeping
  40 ms of pad.
- **Fade in / fade out** — milliseconds, with a `linear`, `exponential` or
  `logarithmic` curve.
- **Speed** — 0.5× to 2× via interpolation, so 2× halves the duration.
- **Gain** — −12 dB to +12 dB.
- **Low-pass / high-pass** — 0 (off) up to 12 kHz / 4 kHz.
- **Reverse** — plays the buffer backwards.
- **Loop to** — repeats the buffer up to a target length in seconds.
- **Normalise** — scales the peak to 0.89 (about −1 dBFS).

Order of operations: filter → reverse → fade → speed → gain → loop → normalise →
soft limiter. Every edit stores its `ops` in the metadata and links back with
`editedFrom`.

## HTTP API

| Endpoint | Body | Result |
|---|---|---|
| `GET /api/music` | — | `{ tracks, styles, scales, keys }` |
| `POST /api/music/generate` | `{style,key,scale,tempo,bars,seed,sampleRate}` | new track + full list |
| `POST /api/music/process` | `{id, trim, fadeInMs, fadeOutMs, fadeCurve, speed, gainDb, lowpassHz, highpassHz, reverse, loopSeconds, normalize, peak}` | edited copy + list |
| `GET /api/music/midi?id=<id>` | — | Standard MIDI File (`audio/midi`) |
| `POST /api/music/delete` | `{id}` | removes the WAV and its JSON |
| `GET /music/<file>` | — | the WAV itself |

Tracks saved before v1.17 have no peak/analysis metadata; `GET /api/music`
rebuilds both from the WAV on the first listing and writes them back, so old
libraries get a waveform and a level readout too.

All ids are sanitised with `path.basename` and every path is checked against
`app/music/`, so a crafted id cannot escape the folder. Edit ids include a
timestamp plus a random suffix, so two edits in the same second cannot overwrite
each other.

## Tests

```bash
node --test scripts/tests/audio.test.cjs   # 15 tests: WAV, ops, filters, synth
node --test scripts/tests/midi.test.cjs    # 6 tests: header, tempo, notes, clamping
node scripts/dev/music-e2e.cjs             # 27 checks on a real server
```

The end-to-end script generates a track, decodes the WAV it downloads (stereo,
44.1 kHz, channels actually differ), checks the analysis and waveform, processes
a 2× copy, downloads and parses the MIDI export, strips peaks from a metadata
file to prove the legacy backfill, processes a filtered/reversed/looped/gain
copy, lists all three and deletes one — all on a throwaway root.
