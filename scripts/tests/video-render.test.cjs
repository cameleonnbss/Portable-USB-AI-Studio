/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const render = require("../server/video-render.cjs");

test("frame sequences become an H.264 MP4 command", () => {
  const args = render.buildFramesToVideoArgs({ framesDir: "/tmp/frames", fps: 24, out: "/tmp/out.mp4" });
  assert.equal(args[0], "-y");
  assert.ok(args.includes("-framerate"));
  assert.equal(args[args.indexOf("-framerate") + 1], "24");
  assert.match(args[args.indexOf("-i") + 1], /frame_%06d\.png$/);
  assert.ok(args.includes("libx264"));
  assert.ok(args.includes("-movflags"));
  assert.equal(args[args.length - 1], "/tmp/out.mp4");
  const vf = args[args.indexOf("-vf") + 1];
  assert.match(vf, /format=yuv420p/);
});

test("an audio track is muxed with AAC and -shortest", () => {
  const args = render.buildFramesToVideoArgs({ framesDir: "/tmp/f", fps: 16, out: "/tmp/o.mp4", audio: "/tmp/a.wav" });
  const audioInput = args.indexOf("-i", args.indexOf("-i") + 1);
  assert.equal(args[audioInput + 1], "/tmp/a.wav");
  assert.equal(args[args.indexOf("-c:a") + 1], "aac");
  assert.ok(args.includes("-shortest"));
});

test("scale is forced to even dimensions", () => {
  const args = render.buildFramesToVideoArgs({ framesDir: "/tmp/f", fps: 16, out: "/tmp/o.mp4", width: 833, height: 479 });
  const vf = args[args.indexOf("-vf") + 1];
  assert.match(vf, /scale=834:480/);
});

test("muxing copies the video stream and only encodes audio", () => {
  const args = render.buildMuxArgs({ video: "v.mp4", audio: "a.wav", out: "o.mp4" });
  assert.equal(args[args.indexOf("-c:v") + 1], "copy");
  assert.equal(args[args.indexOf("-c:a") + 1], "aac");
  assert.deepEqual(args.slice(args.indexOf("-map"), args.indexOf("-map") + 4), ["-map", "0:v:0", "-map", "1:a:0"]);
  assert.throws(() => render.buildMuxArgs({ video: "v.mp4" }), /needs video, audio and out/);
});

test("probe helpers read ffprobe JSON", () => {
  assert.equal(render.hasAudioStream({ streams: [{ codec_type: "video" }, { codec_type: "audio" }] }), true);
  assert.equal(render.hasAudioStream({ streams: [{ codec_type: "video" }] }), false);
  assert.equal(render.hasAudioStream(null), false);
  assert.equal(render.probeDurationSeconds({ format: { duration: "4.25" } }), 4.25);
  assert.equal(render.probeDurationSeconds({}), 0);
  assert.equal(render.parseFfmpegVersion("ffmpeg version 7.1.1 Copyright"), "7.1.1");
  assert.equal(render.parseFfmpegVersion("nonsense"), "");
});

test("ffmpeg discovery looks next to the studio first", () => {
  const win = render.ffmpegCandidates({ platform: "win32", env: {}, root: "/studio" });
  assert.ok(win[0].endsWith("tools/ffmpeg/bin/ffmpeg.exe") || win[0].includes("tools\\ffmpeg\\bin\\ffmpeg.exe"));
  const linux = render.ffmpegCandidates({ platform: "linux", env: { STUDIO_FFMPEG: "/opt/ffmpeg" }, root: "/studio" });
  assert.equal(linux[0], "/opt/ffmpeg");
  assert.equal(linux[linux.length - 1], "ffmpeg");
  assert.match(render.installHint("win32"), /winget|tools/);
});

test("the soundtrack is a real stereo WAV of the requested length", () => {
  const result = render.synthesizeSoundtrack({ seconds: 2, style: "cinematic", seed: 3 });
  const buffer = result.buffer;
  assert.equal(buffer.toString("ascii", 0, 4), "RIFF");
  assert.equal(buffer.toString("ascii", 8, 12), "WAVE");
  assert.equal(buffer.readUInt16LE(22), 2, "stereo");
  assert.equal(buffer.readUInt32LE(24), 44100);
  const dataSize = buffer.readUInt32LE(40);
  assert.equal(dataSize, Math.round(2 * 44100) * 2 * 2);
  assert.equal(result.style, "cinematic");
  assert.ok(result.bpm > 0);

  // Not silence: at least one sample is well above the noise floor.
  let peak = 0;
  for (let offset = 44; offset < buffer.length; offset += 2) {
    peak = Math.max(peak, Math.abs(buffer.readInt16LE(offset)));
  }
  assert.ok(peak > 3000, `peak ${peak} should be audible`);
});

test("every soundtrack style renders without throwing", () => {
  for (const style of render.listSoundtrackStyles()) {
    const result = render.synthesizeSoundtrack({ seconds: 0.5, style: style.id, seed: 9 });
    assert.ok(result.buffer.length > 44, `${style.id} produced no audio`);
  }
  assert.equal(render.listSoundtrackStyles().length >= 6, true);
  assert.equal(render.findSoundtrackStyle("nope"), null);
});
