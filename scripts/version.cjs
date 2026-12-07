/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

// Single source of truth for the studio version and the release repository.
//
// A literal is used (instead of reading package.json) because the packaged
// executable only guarantees the modules it requires are inside the snapshot.
// `scripts/tests/updater.test.cjs` keeps this value, package.json and the
// frontend package.json in sync.

const VERSION = "1.24.1";
const REPO = "cameleonnbss/Portable-USB-AI-Studio";
const RELEASES_PAGE = `https://github.com/${REPO}/releases`;
const API_LATEST_RELEASE = `https://api.github.com/repos/${REPO}/releases/latest`;
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}`;

// Committed artifacts, used by the auto-updater because release assets cannot
// be attached from this environment. They live on the release tag itself.
const ARTIFACT_PATHS = {
  bundle: (version) => `dist-release/PortableAIStudio-${version}.tar.gz`,
  binary: (target, suffix) => `dist-exe/PortableAIStudio-${target}${suffix}`,
};

module.exports = {
  VERSION,
  REPO,
  RELEASES_PAGE,
  API_LATEST_RELEASE,
  RAW_BASE,
  ARTIFACT_PATHS,
};
