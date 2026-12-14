/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Hugging Face publishes the SHA-256 and size of LFS model files in the
 * response headers of a /resolve/ URL. Read them before the download starts, so
 * a known checksum is verified instead of trusting the CDN blindly.
 */

"use strict";

const http = require("http");
const https = require("https");

function cleanSha(value) {
  const text = String(value || "")
    .trim()
    .replace(/^W\//i, "")
    .replace(/^"|"$/g, "")
    .toLowerCase();
  return /^[a-f0-9]{64}$/.test(text) ? text : "";
}

function parseMetadataHeaders(headers = {}, { trustEtag = false } = {}) {
  const get = (name) => headers[name] ?? headers[String(name).toLowerCase()] ?? headers[String(name).toUpperCase()];
  // On Hugging Face the final CDN `etag` is not the LFS SHA-256. Only the
  // x-linked headers of the /resolve/ redirect are trusted for model files.
  const sha256 = cleanSha(get("x-linked-etag"))
    || cleanSha(get("x-linked-sha256"))
    || (trustEtag ? cleanSha(get("etag")) : "");
  const sizeValue = Number(get("x-linked-size") || get("content-length") || 0);
  return {
    sha256,
    sizeBytes: Number.isFinite(sizeValue) && sizeValue > 0 ? sizeValue : 0,
  };
}

function isHuggingFaceUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "huggingface.co" || host.endsWith(".huggingface.co") || host === "hf.co";
  } catch (_) {
    return false;
  }
}

/**
 * HEAD the file, follow redirects, and return the known checksum/size. Any
 * network or header problem returns empty fields; it must never block a
 * download that would otherwise work.
 */
function readKnownMetadata(url, { timeoutMs = 5000, maxRedirects = 5, trustEtag = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value || { sha256: "", sizeBytes: 0 });
    };
    const visit = (target, redirectsLeft, carried = { sha256: "", sizeBytes: 0 }) => {
      let parsed;
      try {
        parsed = new URL(target);
      } catch (_) {
        finish();
        return;
      }
      const client = parsed.protocol === "https:" ? https : http;
      const request = client.request(target, { method: "HEAD", timeout: timeoutMs }, (response) => {
        const status = Number(response.statusCode) || 0;
        const location = response.headers.location;
        const current = parseMetadataHeaders(response.headers, { trustEtag });
        if ([301, 302, 303, 307, 308].includes(status) && location && redirectsLeft > 0) {
          response.resume();
          visit(new URL(location, target).toString(), redirectsLeft - 1, {
            sha256: carried.sha256 || current.sha256,
            sizeBytes: carried.sizeBytes || current.sizeBytes,
          });
          return;
        }
        response.resume();
        finish({
          sha256: carried.sha256 || current.sha256,
          sizeBytes: Math.max(carried.sizeBytes, current.sizeBytes),
        });
      });
      request.on("timeout", () => request.destroy());
      request.on("error", () => finish());
      request.end();
    };
    visit(url, maxRedirects);
  });
}

async function resolveHuggingFaceMetadata(url, options = {}) {
  if (!isHuggingFaceUrl(url)) return { sha256: "", sizeBytes: 0 };
  return readKnownMetadata(url, { ...options, trustEtag: false });
}

module.exports = {
  cleanSha,
  parseMetadataHeaders,
  isHuggingFaceUrl,
  readKnownMetadata,
  resolveHuggingFaceMetadata,
};
