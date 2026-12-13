// Download size and time estimates for the first-run screen. The time is a
// reference, not a promise: it uses a clearly labelled speed so the person can
// judge it against their own connection.

export const DEFAULT_REFERENCE_MBPS = 8;

export function formatModelSize(sizeGb) {
  const gb = Math.max(0, Number(sizeGb) || 0);
  if (gb <= 0) return "size unknown";
  if (gb < 1) return `${Math.max(1, Math.round(gb * 1024))} MB`;
  return `${Math.round(gb * 10) / 10} GB`;
}

export function estimateDownloadSeconds(sizeGb, referenceMbps = DEFAULT_REFERENCE_MBPS) {
  const mb = Math.max(0, Number(sizeGb) || 0) * 1024;
  const speed = Math.max(0, Number(referenceMbps) || 0);
  if (mb <= 0 || speed <= 0) return 0;
  return Math.ceil(mb / speed);
}

export function formatDownloadEta(sizeGb, referenceMbps = DEFAULT_REFERENCE_MBPS) {
  const seconds = estimateDownloadSeconds(sizeGb, referenceMbps);
  if (!seconds) return "time unknown";
  const speedLabel = `${Math.round(Number(referenceMbps) || 0)} MB/s`;
  if (seconds < 60) return `under 1 min at ${speedLabel}`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `about ${minutes} min at ${speedLabel}`;
  const hours = Math.ceil(minutes / 60);
  return `about ${hours} h at ${speedLabel}`;
}
