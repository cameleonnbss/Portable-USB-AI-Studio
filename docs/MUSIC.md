# Music Studio

Local, offline music sketches plus a small set of audio tools. No model, no
download, no key — the studio synthesises a WAV in a fraction of a second.

## Generating a track

Open **Music Studio** in the sidebar, pick a style, a root note, a scale, a tempo,
a bar count and a seed, then press **Generate track**.

| Style | What you get |
|---|---|
| `lofi` | Soft sine pad with sevenths, slow bass, sparse beat |
| `synthwave` | Saw pad, driving eighth-note square bass, arpeggio, kick and hats |
| `ambient` | Slow pads, no drums, long attacks |
| `chiptune` | Square leads, triangle bass, 8-bit drums |

Scales: `major`, `minor`, `dorian`, `pentatonic`, `minorPentatonic`.
Root notes: C, D, E, F, G, A, B and the common sharps/flats.

The same settings and seed always give the same track, so you can change one
value and compare. Every render is a 24 kHz, 16-bit mono WAV saved with its
metadata under `app/music/` and served at `/music/<file>.wav`.

The response also lists the chord progression, e.g.
`chords: [{ bar: 1, degree: 0 }, { bar: 2, degree: 5 }, …]`, built from the
style's degree pattern.

## Audio tools

Select a track and apply, producing a **new** file (the original is untouched):

- **Trim silence** — removes leading/trailing audio below a threshold, keeping
  40 ms of pad.
- **Fade in / fade out** — milliseconds, applied before normalisation.
- **Speed** — 0.5× to 2× via linear resampling, so 2× halves the duration.
- **Normalise** — scales the peak to 0.89 (about −1 dBFS).

## HTTP API

| Endpoint | Body | Result |
|---|---|---|
| `GET /api/music` | — | `{ tracks, styles, scales, keys }` |
| `POST /api/music/generate` | `{style,key,scale,tempo,bars,seed}` | new track + full list |
| `POST /api/music/process` | `{id, trim, fadeInMs, fadeOutMs, speed, normalize, peak}` | edited copy + list |
| `POST /api/music/delete` | `{id}` | removes the WAV and its JSON |
| `GET /music/<file>` | — | the WAV itself |

All ids are sanitised with `path.basename` and every path is checked against
`app/music/`, so a crafted id cannot escape the folder.

## Tests

```bash
node --test scripts/tests/audio.test.cjs   # WAV, ops, synth
node scripts/dev/music-e2e.cjs             # 15 checks on a real server
```

The end-to-end script generates a track, decodes the WAV it downloads, processes
a copy at 2× speed, lists both and deletes one — all on a throwaway root.
