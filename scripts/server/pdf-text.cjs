/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Local PDF text extraction, with no third-party service and no native tool.
 * It reads the PDF streams, inflates FlateDecode content, follows ToUnicode
 * maps when a font provides one, and rebuilds text from Tj/TJ operators. A PDF
 * with no text layer (a scan) returns hasText=false so the UI can say so.
 *
 * This is deliberately a text reader, not a full PDF renderer: images and
 * layout are ignored.
 */

"use strict";

const zlib = require("zlib");

const MAX_STREAM_BYTES = 32 * 1024 * 1024;
const MAX_TEXT_CHARS = 2 * 1024 * 1024;

function decodeUtf16BeHex(hex) {
  const clean = String(hex || "").replace(/[^0-9a-f]/gi, "");
  if (!clean) return "";
  const buffer = Buffer.from(clean.length % 2 ? clean + "0" : clean, "hex");
  let out = "";
  for (let index = 0; index + 1 < buffer.length; index += 2) {
    out += String.fromCharCode((buffer[index] << 8) | buffer[index + 1]);
  }
  return out;
}

/** Parse ToUnicode CMaps into 1-byte and 2-byte code maps. */
function parseToUnicode(text) {
  const oneByte = new Map();
  const twoByte = new Map();

  const add = (sourceHex, destinationHex) => {
    const source = String(sourceHex || "").replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (!source) return;
    const value = decodeUtf16BeHex(destinationHex);
    if (!value) return;
    if (source.length <= 2) oneByte.set(source, value);
    else twoByte.set(source, value);
  };

  const charBlocks = text.match(/beginbfchar[\s\S]*?endbfchar/g) || [];
  for (const block of charBlocks) {
    const regex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let match;
    while ((match = regex.exec(block))) add(match[1], match[2]);
  }

  const rangeBlocks = text.match(/beginbfrange[\s\S]*?endbfrange/g) || [];
  for (const block of rangeBlocks) {
    const regex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<([0-9A-Fa-f]+)>|\[([\s\S]*?)\])/g;
    let match;
    while ((match = regex.exec(block))) {
      const startCode = parseInt(match[1], 16);
      const endCode = parseInt(match[2], 16);
      if (!Number.isFinite(startCode) || !Number.isFinite(endCode) || endCode < startCode) continue;
      const count = Math.min(4096, endCode - startCode + 1);
      const width = Math.max(2, match[1].length);
      if (match[4]) {
        const destination = decodeUtf16BeHex(match[4]);
        if (!destination) continue;
        const base = destination.split("").map((char) => char.charCodeAt(0));
        for (let offset = 0; offset < count; offset += 1) {
          const chars = base.map((code) => String.fromCharCode(code));
          if (chars.length > 0) {
            chars[chars.length - 1] = String.fromCharCode(base[base.length - 1] + offset);
          }
          const code = (startCode + offset).toString(16).toUpperCase().padStart(width, "0");
          const map = width <= 2 ? oneByte : twoByte;
          map.set(code, chars.join(""));
        }
      } else if (match[5] !== undefined) {
        const entries = [...match[5].matchAll(/<([0-9A-Fa-f]+)>/g)].map((item) => item[1]);
        for (let offset = 0; offset < Math.min(count, entries.length); offset += 1) {
          add((startCode + offset).toString(16).padStart(width, "0"), entries[offset]);
        }
      }
    }
  }

  return { oneByte, twoByte, size: oneByte.size + twoByte.size };
}

function decodeBytes(buffer, maps) {
  if (!buffer || buffer.length === 0) return "";
  const candidates = [];

  const tryMap = (width, map) => {
    if (!map || map.size === 0) return;
    let out = "";
    let mapped = 0;
    let codes = 0;
    for (let index = 0; index + width <= buffer.length; index += width) {
      const code = buffer.subarray(index, index + width).toString("hex").toUpperCase();
      codes += 1;
      if (map.has(code)) {
        out += map.get(code);
        mapped += 1;
      } else {
        out += "\uFFFD";
      }
    }
    if (codes > 0 && mapped > 0) candidates.push({ text: out, score: mapped / codes, mapped });
  };

  tryMap(2, maps?.twoByte);
  tryMap(1, maps?.oneByte);

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score || b.mapped - a.mapped);
    if (candidates[0].score >= 0.5) return candidates[0].text;
  }

  // A common PDF encoding: UTF-16BE with a zero high byte for ASCII.
  if (buffer.length >= 2 && buffer.length % 2 === 0) {
    let zeroHigh = 0;
    for (let index = 0; index < buffer.length; index += 2) {
      if (buffer[index] === 0) zeroHigh += 1;
    }
    if (zeroHigh >= buffer.length / 4) {
      let out = "";
      for (let index = 0; index + 1 < buffer.length; index += 2) {
        out += String.fromCharCode((buffer[index] << 8) | buffer[index + 1]);
      }
      return out;
    }
  }

  return buffer.toString("latin1");
}

function decodePdfLiteral(raw) {
  const bytes = [];
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char !== "\\") {
      bytes.push(raw.charCodeAt(index));
      continue;
    }
    index += 1;
    if (index >= raw.length) break;
    const escaped = raw[index];
    if (escaped === "n") bytes.push(10);
    else if (escaped === "r") bytes.push(13);
    else if (escaped === "t") bytes.push(9);
    else if (escaped === "b") bytes.push(8);
    else if (escaped === "f") bytes.push(12);
    else if (escaped === "\r") {
      if (raw[index + 1] === "\n") index += 1;
    } else if (escaped === "\n") {
      // A line continuation adds no byte.
    } else if (/[0-7]/.test(escaped)) {
      let octal = escaped;
      for (let extra = 0; extra < 2 && /[0-7]/.test(raw[index + 1] || ""); extra += 1) {
        octal += raw[index + 1];
        index += 1;
      }
      bytes.push(parseInt(octal, 8) & 0xff);
    } else {
      bytes.push(escaped.charCodeAt(0));
    }
  }
  return Buffer.from(bytes);
}

function parsePdfLiteralAt(text, start) {
  let depth = 1;
  let index = start + 1;
  let raw = "";
  while (index < text.length && depth > 0) {
    const char = text[index];
    if (char === "\\") {
      raw += char;
      index += 1;
      if (index < text.length) raw += text[index];
      index += 1;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) {
        index += 1;
        break;
      }
    }
    raw += char;
    index += 1;
  }
  return { bytes: decodePdfLiteral(raw), end: index };
}

function appendText(parts, value, { space = false } = {}) {
  if (!value) return;
  const clean = value.replace(/\u0000/g, "");
  if (!clean) return;
  if (space && parts.length > 0) {
    const last = parts[parts.length - 1];
    if (last && !/\s$/.test(last) && !/^\s/.test(clean)) parts.push(" ");
  }
  parts.push(clean);
}

/** Turn one decoded content stream into readable text. */
function contentStreamToText(content, maps) {
  const text = content.toString("latin1");
  const parts = [];
  const operands = [];
  let array = null;
  let index = 0;
  let lastTextX = null;
  let lastTextY = null;

  const readNumber = () => {
    let start = index;
    if (text[index] === "-" || text[index] === "+") index += 1;
    while (index < text.length && /[0-9.]/.test(text[index])) index += 1;
    return Number(text.slice(start, index));
  };

  const handleOperator = (operator) => {
    if (operator === "Tj" || operator === "'" || operator === "\"") {
      const value = operands[operands.length - 1];
      if (value && value.type === "string") {
        if (operator !== "Tj") parts.push("\n");
        appendText(parts, decodeBytes(value.bytes, maps));
      }
    } else if (operator === "TJ") {
      const items = operands[operands.length - 1];
      if (items && items.type === "array") {
        for (const item of items.items) {
          if (item.type === "string") {
            appendText(parts, decodeBytes(item.bytes, maps));
          } else if (item.type === "number" && item.value <= -500) {
            if (parts.length && !/\s$/.test(parts[parts.length - 1])) parts.push(" ");
          }
        }
      }
    } else if (["Td", "TD"].includes(operator)) {
      // A Td with a vertical move starts a new line. A pure horizontal move
      // only repositions the next word; the PDF itself carries its spaces.
      const numbers = operands.filter((item) => item.type === "number");
      const deltaY = numbers.length >= 2 ? numbers[numbers.length - 1].value : 0;
      if (Math.abs(deltaY) > 0.5 && parts.length && !/\n$/.test(parts[parts.length - 1])) {
        parts.push("\n");
      }
    } else if (operator === "Tm") {
      // Chrome and other writers often start a new BT block for every cell.
      // Use the text matrix to put table cells on one line and rows on
      // separate lines; without this, words from different cells run together.
      const numbers = operands.filter((item) => item.type === "number");
      if (numbers.length >= 6) {
        const x = numbers[numbers.length - 2].value;
        const y = numbers[numbers.length - 1].value;
        if (lastTextY != null && parts.length > 0) {
          const last = parts[parts.length - 1];
          if (Math.abs(y - lastTextY) > 0.5) {
            if (!/\n$/.test(last)) parts.push("\n");
          } else if (x > lastTextX + 0.5 && !/\s$/.test(last)) {
            parts.push(" ");
          }
        }
        lastTextX = x;
        lastTextY = y;
      }
    } else if (["T*", "ET"].includes(operator)) {
      if (operator === "T*" && parts.length && !/\n$/.test(parts[parts.length - 1])) {
        parts.push("\n");
      }
    }
    operands.length = 0;
  };

  while (index < text.length) {
    const char = text[index];
    if (char === "%") {
      while (index < text.length && text[index] !== "\n" && text[index] !== "\r") index += 1;
      continue;
    }
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "(") {
      const parsed = parsePdfLiteralAt(text, index);
      index = parsed.end;
      const entry = { type: "string", bytes: parsed.bytes };
      if (array) array.items.push(entry);
      else operands.push(entry);
      continue;
    }
    if (char === "<" && text[index + 1] !== "<") {
      const end = text.indexOf(">", index + 1);
      if (end === -1) break;
      const hex = text.slice(index + 1, end).replace(/[^0-9a-f]/gi, "");
      const entry = { type: "string", bytes: Buffer.from(hex.length % 2 ? hex + "0" : hex, "hex") };
      index = end + 1;
      if (array) array.items.push(entry);
      else operands.push(entry);
      continue;
    }
    if (char === "<" && text[index + 1] === "<") {
      const end = text.indexOf(">>", index + 2);
      index = end === -1 ? index + 2 : end + 2;
      continue;
    }
    if (char === "[" && !array) {
      array = { type: "array", items: [] };
      index += 1;
      continue;
    }
    if (char === "]" && array) {
      operands.push(array);
      array = null;
      index += 1;
      continue;
    }
    if (char === "/") {
      index += 1;
      while (index < text.length && !/[\s()[\]<>{}%/]/.test(text[index])) index += 1;
      continue;
    }
    if (/[-+0-9.]/.test(char)) {
      const value = readNumber();
      const entry = { type: "number", value };
      if (array) array.items.push(entry);
      else operands.push(entry);
      continue;
    }
    if (/[A-Za-z*'"]/.test(char)) {
      const start = index;
      while (index < text.length && /[A-Za-z*'"]/.test(text[index])) index += 1;
      handleOperator(text.slice(start, index));
      continue;
    }
    index += 1;
  }

  return parts.join("")
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_TEXT_CHARS);
}

function extractStreams(buffer) {
  const latin = buffer.toString("latin1");
  const streams = [];
  let searchAt = 0;

  while (searchAt < latin.length) {
    const keyword = latin.indexOf("stream", searchAt);
    if (keyword === -1) break;
    if (latin.startsWith("endstream", keyword)) {
      searchAt = keyword + 9;
      continue;
    }
    let start = keyword + 6;
    if (latin[start] === "\r") start += 1;
    if (latin[start] === "\n") start += 1;
    const end = latin.indexOf("endstream", start);
    if (end === -1) break;

    let endData = end;
    if (latin[endData - 1] === "\n") endData -= 1;
    if (latin[endData - 1] === "\r") endData -= 1;

    const dictStart = Math.max(0, latin.lastIndexOf("<<", keyword));
    const dict = latin.slice(dictStart, keyword);
    let data = buffer.subarray(start, endData);

    if (/\/FlateDecode/.test(dict)) {
      try {
        data = zlib.inflateSync(data, { maxOutputLength: MAX_STREAM_BYTES });
      } catch (_) {
        data = null;
      }
    }
    if (data && data.length > 0 && data.length <= MAX_STREAM_BYTES * 2) {
      streams.push({ dict, data });
    }
    searchAt = end + 9;
  }

  return { streams, latin };
}

function extractPdfText(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("The PDF file is empty.");
  }
  if (buffer.subarray(0, 1024).toString("latin1").includes("%PDF-") === false) {
    throw new Error("This file is not a PDF.");
  }

  const { streams, latin } = extractStreams(buffer);
  if (/\/Encrypt\b/.test(latin)) {
    throw new Error("This PDF is encrypted. Remove the password and try again.");
  }

  let maps = { oneByte: new Map(), twoByte: new Map(), size: 0 };
  for (const stream of streams) {
    const sample = stream.data.toString("latin1");
    if (sample.includes("beginbfchar") || sample.includes("beginbfrange")) {
      const parsed = parseToUnicode(sample);
      if (parsed.size > 0) {
        maps = {
          oneByte: new Map([...maps.oneByte, ...parsed.oneByte]),
          twoByte: new Map([...maps.twoByte, ...parsed.twoByte]),
          size: maps.size + parsed.size,
        };
      }
    }
  }

  const pages = (latin.match(/\/Type\s*\/Page(?!s)/g) || []).length || 1;
  const chunks = [];
  for (const stream of streams) {
    const sample = stream.data.toString("latin1");
    if (sample.includes("beginbfchar") || sample.includes("beginbfrange")) continue;
    if (!/(?:BT|Tj|TJ)/.test(sample)) continue;
    const extracted = contentStreamToText(stream.data, maps);
    if (extracted) chunks.push(extracted);
  }

  const text = chunks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_TEXT_CHARS);
  if (!text) {
    return {
      text: "",
      chars: 0,
      pages,
      hasText: false,
      reason: "This PDF has no extractable text. It may be a scan or an image-only PDF.",
    };
  }
  return { text, chars: text.length, pages, hasText: true, reason: "" };
}

module.exports = { extractPdfText };
