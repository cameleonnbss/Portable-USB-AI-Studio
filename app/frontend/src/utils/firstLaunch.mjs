// Turn the read-only install report into the three lines a first launch
// shows: Node, free space, text models. A missing item carries the exact
// gesture that installs it. No server call and no guess here.

import { firstLaunchCopy, firstLaunchLanguage } from "./firstLaunchCopy.mjs";

export const FIRST_LAUNCH_MIN_FREE_BYTES = 512 * 1024 * 1024;

// The smallest real chat model. The download needs the weights plus room for
// the temporary file and the first answers.
export const FIRST_MODEL = {
  filename: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
  bytes: 491400032,
  downloadUrl: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
};
export const FIRST_MODEL_HEADROOM_BYTES = 128 * 1024 * 1024;

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function firstLaunchView(report, { language = "en", platform } = {}) {
  const copy = firstLaunchCopy(firstLaunchLanguage(language));
  const node = report?.node || {};
  const modelCount = Number(report?.models?.count) || 0;
  const modelNames = Array.isArray(report?.models?.names) ? report.models.names : [];
  const freeRaw = report?.freeBytes;
  const total = Number(report?.totalBytes);
  const free = Number(freeRaw);
  const minimum = Number(report?.minimumFreeBytes) || FIRST_LAUNCH_MIN_FREE_BYTES;
  const hasFree = freeRaw !== null && freeRaw !== undefined && Number.isFinite(free) && free >= 0;
  const spaceOk = hasFree && free >= minimum;
  const nodeOk = node.ok === true;
  const modelsOk = modelCount > 0;
  const system = platform || report?.platform || "linux";

  const rows = [
    {
      id: "node",
      ok: nodeOk,
      label: copy.node,
      value: nodeOk
        ? [node.version || copy.nodeFound, node.path].filter(Boolean).join(" · ")
        : `${copy.nodeMissing}${node.path ? `: ${node.path}` : ""}`,
      action: nodeOk ? "" : copy.actionNode(system),
    },
    {
      id: "space",
      ok: spaceOk && hasFree,
      label: copy.space,
      value: !hasFree
        ? copy.spaceUnknown
        : total > 0
          ? `${formatBytes(free)} ${copy.freeOf} ${formatBytes(total)}`
          : formatBytes(free),
      action: spaceOk && hasFree ? "" : copy.actionSpace,
    },
    {
      id: "models",
      ok: modelsOk,
      label: copy.models,
      value: modelsOk
        ? `${modelCount} ${modelCount === 1 ? copy.modelOne : copy.modelMany}${modelNames.length ? ` · ${modelNames.slice(0, 3).join(", ")}` : ""}`
        : copy.noModel,
      action: modelsOk ? "" : copy.actionModels,
    },
  ];

  const downloadNeeded = FIRST_MODEL.bytes + FIRST_MODEL_HEADROOM_BYTES;
  const downloadAllowed = !modelsOk && hasFree && free >= downloadNeeded;
  const modelDownload = {
    ...FIRST_MODEL,
    neededBytes: downloadNeeded,
    allowed: downloadAllowed,
    reason: modelsOk ? "installed" : !hasFree ? "space-unknown" : downloadAllowed ? "ready" : "low-space",
    missingBytes: downloadAllowed || !hasFree ? 0 : Math.max(0, downloadNeeded - free),
  };

  const missing = rows.filter((row) => !row.ok);
  return {
    copy,
    rows,
    modelDownload,
    ready: missing.length === 0,
    missingCount: missing.length,
    status: missing.length === 0 ? copy.ready : missing.length === 1 ? copy.missingOne : `${missing.length} ${copy.missingMany}`,
  };
}
