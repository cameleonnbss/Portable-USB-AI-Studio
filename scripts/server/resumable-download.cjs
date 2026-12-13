/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * Resumable HTTP downloads.
 *
 * Model weights are gigabytes. Before this module, one dropped connection
 * deleted the `.part` file and the next attempt started again at byte 0. Here
 * the partial file is kept and the request asks for the rest with a Range
 * header, so a 16 GB video model only downloads what is still missing. A short
 * network failure is retried on its own, from the byte reached.
 *
 * The module is transport only: it reports progress and leaves the state, the
 * messages and the UI to the caller.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");
const { pipeline } = require("stream/promises");

const DEFAULT_RETRIES = 3;
const DEFAULT_TIMEOUT_MS = 120000;
const RETRYABLE_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "ERR_STREAM_PREMATURE_CLOSE",
  "ERR_STREAM_DESTROYED",
]);
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

function fileSize(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() ? stat.size : 0;
  } catch (_) {
    return 0;
  }
}

function retryableError(message, extra = {}) {
  const err = new Error(message);
  err.retryable = true;
  return Object.assign(err, extra);
}

function isRetryable(err) {
  if (!err) return false;
  if (err.retryable) return true;
  return Boolean(err.code && RETRYABLE_CODES.has(err.code));
}

function parseContentRange(value) {
  const text = String(value || "");
  // "bytes 10-19/100" on a 206, "bytes */100" on a 416.
  const match = text.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (match) {
    return {
      start: Number(match[1]),
      end: Number(match[2]),
      total: match[3] === "*" ? 0 : Number(match[3]),
    };
  }
  const unsatisfied = text.match(/^bytes\s+\*\/(\d+)$/i);
  if (unsatisfied) return { start: null, end: null, total: Number(unsatisfied[1]) };
  return null;
}

/** GET with redirects, keeping the same headers on every hop. */
function requestFollowingRedirects(targetUrl, headers, timeoutMs, onRequest, redirectsLeft = 6) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch (_) {
      reject(new Error(`Invalid download URL: ${targetUrl}`));
      return;
    }
    const client = parsed.protocol === "https:" ? https : http;
    const request = client.get(targetUrl, { headers, timeout: timeoutMs }, (response) => {
      onRequest?.(request);
      const location = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && location) {
        if (redirectsLeft <= 0) {
          response.resume();
          reject(new Error("Too many redirects."));
          return;
        }
        response.resume();
        request.destroy();
        const next = new URL(location, targetUrl).toString();
        requestFollowingRedirects(next, headers, timeoutMs, onRequest, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      resolve({ response, request });
    });
    request.on("timeout", () => {
      request.destroy(Object.assign(new Error("Download timed out: no data for 2 minutes."), { retryable: true }));
    });
    request.on("error", reject);
  });
}

/**
 * Download `url` into `destPath`, resuming the leftover `destPath.part`.
 *
 * Returns { promise, cancel, partPath, isCancelled }.
 * `promise` resolves with { bytes, resumedFrom } and rejects with an Error that
 * carries `cancelled: true` after cancel().
 *
 * Options:
 *   onProgress({ downloadedBytes, totalBytes, bytesPerSecond, attempt, resumedFrom })
 *   onHeaders({ totalBytes, resumedFrom, attempt }) — throw to abort (for example
 *     when the disk is too small); a plain Error is not retried.
 *   onRetry({ error, attempt, maxRetries, delayMs })
 *   describeHttpError(status, headers, url) — caller's own message
 *   maxRetries, retryDelayMs, timeoutMs, headers
 */
function downloadWithResume(options = {}) {
  const {
    url,
    destPath,
    headers: extraHeaders = {},
    onProgress = () => {},
    onHeaders = () => {},
    onRetry = () => {},
    describeHttpError = (status) => `HTTP ${status}`,
    maxRetries = DEFAULT_RETRIES,
    retryDelayMs = 700,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    abortHandle = null,
    shouldAbort = null,
  } = options;

  if (!url) throw new Error("downloadWithResume needs a URL.");
  if (!destPath) throw new Error("downloadWithResume needs a destination path.");

  const partPath = `${destPath}.part`;
  let cancelled = false;
  let activeRequest = null;
  let downloadedBytes = 0;
  let totalBytes = 0;
  let lastReportAt = 0;
  let lastReportBytes = 0;
  let lastSpeed = 0;

  const report = (force = false) => {
    const now = Date.now();
    if (!force && now - lastReportAt < 400) return;
    const elapsed = (now - lastReportAt) / 1000;
    if (elapsed > 0) {
      const rate = (downloadedBytes - lastReportBytes) / elapsed;
      // Keep the last real speed when a report lands right after a pause.
      if (rate > 0) lastSpeed = rate;
    }
    lastReportAt = now;
    lastReportBytes = downloadedBytes;
    onProgress({
      downloadedBytes,
      totalBytes,
      bytesPerSecond: lastSpeed,
      attempt,
      resumedFrom,
    });
  };

  let attempt = 0;
  let resumedFrom = 0;

  async function attemptOnce() {
    const existing = fileSize(partPath);
    let append = existing > 0;
    resumedFrom = append ? existing : 0;
    downloadedBytes = existing;
    lastReportAt = Date.now();
    lastReportBytes = existing;

    const headers = {
      Accept: "application/octet-stream, application/x-safetensors, */*",
      ...extraHeaders,
    };
    if (append) headers.Range = `bytes=${existing}-`;

    const { response, request } = await requestFollowingRedirects(url, headers, timeoutMs, (req) => {
      activeRequest = req;
      if (abortHandle) abortHandle.request = req;
    });
    if (cancelled || shouldAbort?.()) {
      response.resume();
      throw Object.assign(new Error("cancelled"), { cancelled: true });
    }

    if (response.statusCode === 416) {
      response.resume();
      const range = parseContentRange(response.headers["content-range"]);
      if (range && range.total > 0 && existing === range.total) {
        // The partial file is already the whole file: nothing left to fetch.
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        try { fs.unlinkSync(destPath); } catch (_) {}
        fs.renameSync(partPath, destPath);
        downloadedBytes = range.total;
        totalBytes = range.total;
        return { bytes: range.total, resumedFrom: existing };
      }
      try { fs.unlinkSync(partPath); } catch (_) {}
      throw retryableError("The server rejected the resume offset; restarting from zero.");
    }

    if (response.statusCode !== 200 && response.statusCode !== 206) {
      response.resume();
      const message = describeHttpError(response.statusCode, response.headers, url);
      const err = new Error(message);
      err.statusCode = response.statusCode;
      err.retryable = RETRYABLE_STATUS.has(response.statusCode);
      throw err;
    }

    const contentType = String(response.headers["content-type"] || "").toLowerCase();
    const looksLikePage = /text\/html|application\/xhtml|application\/json|text\/plain/.test(contentType);
    if (looksLikePage) {
      response.resume();
      throw new Error(
        `The server returned a web page instead of the model file (HTTP ${response.statusCode}, content-type "${contentType || "unknown"}"). ` +
        "Use a direct download link."
      );
    }

    if (response.statusCode === 200 && existing > 0) {
      // The server ignored the Range header. Start over from byte 0 rather than
      // appending the whole file to the partial one.
      append = false;
      resumedFrom = 0;
      downloadedBytes = 0;
      try { fs.unlinkSync(partPath); } catch (_) {}
    }

    if (response.statusCode === 206) {
      const range = parseContentRange(response.headers["content-range"]);
      if (!range || range.start !== existing) {
        response.resume();
        try { fs.unlinkSync(partPath); } catch (_) {}
        throw retryableError("The server sent a mismatched byte range; restarting from zero.");
      }
      totalBytes = range.total || existing + (Number(response.headers["content-length"]) || 0);
    } else {
      totalBytes = Number(response.headers["content-length"]) || 0;
    }

    try {
      onHeaders({ totalBytes, resumedFrom, attempt });
    } catch (err) {
      // A preflight refusal (for example not enough disk) must close the
      // response instead of leaving the socket open until its timeout.
      try { response.destroy(err); } catch (_) {}
      try { request.destroy(err); } catch (_) {}
      throw err;
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const out = fs.createWriteStream(partPath, { flags: append ? "a" : "w" });

    response.on("data", (chunk) => {
      downloadedBytes += chunk.length;
      report();
    });

    try {
      await pipeline(response, out);
    } catch (err) {
      if (cancelled || shouldAbort?.()) throw Object.assign(new Error("cancelled"), { cancelled: true });
      if (isRetryable(err)) throw retryableError(err.message || "The connection dropped.");
      throw err;
    }

    const written = fileSize(partPath);
    if (totalBytes > 0 && written !== totalBytes) {
      throw retryableError(
        `Download incomplete: ${written} of ${totalBytes} bytes arrived.`
      );
    }
    if (totalBytes === 0) totalBytes = written;

    try { fs.unlinkSync(destPath); } catch (_) {}
    fs.renameSync(partPath, destPath);
    downloadedBytes = written;
    report(true);
    return { bytes: written, resumedFrom };
  }

  const promise = (async () => {
    let lastError = null;
    for (attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (cancelled) throw Object.assign(new Error("cancelled"), { cancelled: true });
      try {
        return await attemptOnce();
      } catch (err) {
        lastError = err;
        if (cancelled || shouldAbort?.() || err?.cancelled) {
          throw Object.assign(new Error("cancelled"), { cancelled: true });
        }
        if (!isRetryable(err) || attempt === maxRetries) throw err;
        const delayMs = Math.min(5000, retryDelayMs * (attempt + 1));
        onRetry({ error: err, attempt: attempt + 1, maxRetries, delayMs, downloadedBytes });
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    if (lastError) {
      if (isRetryable(lastError)) {
        throw new Error(
          `Download stopped after ${maxRetries + 1} attempts (${lastError.message}). ` +
          "The partial file is kept — start the download again to resume it."
        );
      }
      throw lastError;
    }
    throw new Error("The download failed.");
  })();

  return {
    promise,
    partPath,
    isCancelled: () => cancelled,
    cancel() {
      cancelled = true;
      try { activeRequest?.destroy(Object.assign(new Error("cancelled"), { cancelled: true })); } catch (_) {}
    },
  };
}

module.exports = {
  downloadWithResume,
  fileSize,
  parseContentRange,
  isRetryable,
  DEFAULT_RETRIES,
};
