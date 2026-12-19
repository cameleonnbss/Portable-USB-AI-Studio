/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useEffect, useState, useCallback } from "react";
import {
  Crop, Sliders, Cpu, Info, MessageSquare, SlidersHorizontal, Zap,
  ChevronDown, Image, Type, Settings2, Gauge, Brain, Sparkles,
  Monitor, HardDrive, MemoryStick, Thermometer, Hash, Layers,
  ChevronRight, Box, Wand2, Lightbulb, RotateCcw, Check, Palette, Volume2,
  DownloadCloud, RefreshCw, Archive, Upload, FileArchive, DatabaseBackup, ShieldCheck, Globe, Wifi,
  Users, UserPlus, Pencil, Trash2, UserCheck, FolderOpen
} from "lucide-react";
import {
  stopServer,
  formatBytes,
  getLlmBackends,
  getLlmStats,
  getLlmStatus,
  benchmarkLlm,
  startLlm,
  stopLlm,
  downloadBackend,
  getDownloadProgress,
  getBackendOptions,
  getBackupInfo,
  getStorageReport,
  exportBackup,
  importBackup,
  getVersionInfo,
  getProfileInfo,
  createProfile,
  renameProfile,
  deleteProfile,
  switchProfile,
  restoreAutoBackup,
  getUpdateStatus,
  checkForUpdates,
  applyUpdate,
  installStagedUpdate,
  getNetworkAccess,
  setNetworkAccess,
  setLocalOnlyMode,
  rotateNetworkCode,
  forgetNetworkDevices,
  getStudioFolders,
  saveStudioFolders,
  getMeasurementHistory,
  saveUiSettings,
  resetUiSettings,
} from "../services/api";
import { THEMES } from "../themes";
import { applyUiSettings, collectUiSettings } from "../utils/uiSettings.mjs";
import { prepareProfileReset, cancelProfileReset } from "../utils/profileStorage.mjs";
import { LANGUAGES, setLanguage as applyLanguage, t as translate, tr } from "../i18n";
import { normalizeImageDimension } from "../utils/imageDimensions.mjs";

const ASPECT_RATIOS = [
  { id: "1:1", label: "1:1 Square", width: 512, height: 512, sdxl_width: 1024, sdxl_height: 1024, desc: "Social posts & avatars" },
  { id: "4:3", label: "4:3 Photo", width: 640, height: 480, sdxl_width: 1152, sdxl_height: 864, desc: "Classic photo look" },
  { id: "16:9", label: "16:9 Landscape", width: 768, height: 432, sdxl_width: 1216, sdxl_height: 684, desc: "Widescreen landscape" },
  { id: "9:16", label: "9:16 Portrait", width: 432, height: 768, sdxl_width: 684, sdxl_height: 1216, desc: "Tall phone screen" }
];

const isSD15OrCustomModel = (modelName) => {
  if (!modelName) return true;
  const name = modelName.toLowerCase();
  if (name.includes("flux") || name.includes("schnell")) return false;
  if (name.includes("sdxl") || name.includes("lightning") || name.includes("turbo")) return false;
  if (name.includes("sd3")) return false;
  return true;
};

// ─── Collapsible Card Component ───
function CollapsibleCard({ icon: Icon, title, subtitle, children, defaultExpanded = false, id, badge, badgeColor }) {
  const [isExpanded, setIsExpanded] = useState(() => {
    const saved = localStorage.getItem(`settings_card_${id}`);
    return saved !== null ? saved === "true" : defaultExpanded;
  });

  const toggle = useCallback(() => {
    const newState = !isExpanded;
    setIsExpanded(newState);
    localStorage.setItem(`settings_card_${id}`, String(newState));
  }, [isExpanded, id]);

  return (
    <div className="collapsible-card">
      <button
        className="collapsible-header"
        onClick={toggle}
        aria-expanded={isExpanded}
        type="button"
      >
        <div className="collapsible-header-left">
          <div className="collapsible-header-icon">
            <Icon size={18} />
          </div>
          <div>
            <div className="collapsible-header-title">
              {title}
              {badge && (
                <span 
                  className="collapsible-header-badge" 
                  style={{ 
                    background: badgeColor || "var(--md-sys-color-primary-container)",
                    color: badgeColor ? "#fff" : "var(--md-sys-color-on-primary-container)"
                  }}
                >
                  {badge}
                </span>
              )}
            </div>
            {subtitle && <div className="collapsible-header-subtitle">{subtitle}</div>}
          </div>
        </div>
        <div className="collapsible-header-right">
          <ChevronDown
            size={20}
            className={`collapsible-chevron ${isExpanded ? "expanded" : ""}`}
          />
        </div>
      </button>
      {isExpanded && (
        <div className="collapsible-content">
          {children}
        </div>
      )}
    </div>
  );
}

// ─── Hardware Tier Badge Component ───
function HardwareTierBadge({ specs }) {
  if (!specs?.tier) return null;

  const tierConfig = {
    high: { icon: "🚀", label: "High-End PC", color: "tier-high", accent: "#22c55e" },
    mid: { icon: "⚖️", label: "Balanced PC", color: "tier-mid", accent: "#3b82f6" },
    low: { icon: "🥔", label: "Potato PC", color: "tier-low", accent: "#f59e0b" },
  };

  const tier = tierConfig[specs.tier] || tierConfig.low;
  const rec = specs.recommended_text_settings;

  return (
    <div className={`hardware-tier-badge ${tier.color}`}>
      <div className="hardware-tier-header">
        <div className="hardware-tier-icon">{tier.icon}</div>
        <div className="hardware-tier-info">
          <div className="hardware-tier-name">{tier.label}</div>
          <div className="hardware-tier-specs">
            {specs.cpu_name} • {specs.cpu_cores_physical} cores • {specs.ram_total_gb}GB RAM
            {specs.gpu_name && specs.gpu_name !== "Loading..." && ` • ${specs.gpu_name}`}
            {specs.gpu_vram_gb > 0 && ` • ${specs.gpu_vram_gb}GB VRAM`}
          </div>
        </div>
      </div>
      {rec && (
        <>
          <div className="hardware-tier-divider" />
          <div className="hardware-tier-chips">
            <span className="hardware-tier-chip">Ctx: {rec.contextSize}</span>
            <span className="hardware-tier-chip">Threads: {rec.threads}</span>
            <span className="hardware-tier-chip">KV: {rec.cacheTypeK}</span>
            <span className="hardware-tier-chip">Batch: {rec.batchSize}</span>
            <span className="hardware-tier-chip">Profile: {rec.performanceProfile}</span>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Premium Toggle Component ───
function PremiumToggle({ checked, onChange, label, description }) {
  return (
    <button
      type="button"
      className="premium-toggle"
      role="switch"
      aria-checked={checked === true}
      onClick={() => onChange(!checked)}
    >
      <span className={`premium-toggle-checkbox ${checked ? "checked" : ""}`} aria-hidden="true">
        {checked && <Check size={14} />}
      </span>
      <span style={{ flex: 1 }}>
        <span className="premium-toggle-label">{label}</span>
        {description && <span className="premium-toggle-desc">{description}</span>}
      </span>
    </button>
  );
}

// ─── Section Header Component ───
function SectionHeader({ icon: Icon, title, count, color, isExpanded, onToggle }) {
  return (
    <div
      className="settings-section-header"
      style={{
        borderLeftColor: color,
        cursor: "pointer",
        userSelect: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
      onClick={onToggle}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
      aria-expanded={isExpanded}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "14px", flex: 1 }}>
        <div className="settings-section-icon" style={{ background: color + "15", color }}>
          <Icon size={22} />
        </div>
        <div className="settings-section-title">{title}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        {count && (
          <span className="settings-section-count">{count} {tr(count === 1 ? "setting" : "settings")}</span>
        )}
        <ChevronDown
          size={20}
          style={{
            transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.3s var(--md-transition-easing)",
            color: isExpanded ? "var(--md-sys-color-primary)" : "var(--md-sys-color-outline)",
            flexShrink: 0
          }}
        />
      </div>
    </div>
  );
}

const getSliderStyle = (value, min, max) => {
  const v = Number(value);
  const mn = Number(min);
  const mx = Number(max);
  const pct = mx === mn ? 0 : ((v - mn) / (mx - mn)) * 100;
  return { "--value": `${pct}%` };
};

// ─── Main Settings Component ───
function Settings({
  constraints,
  setConstraints,
  activeModel,
  specs,
  backendOptions,
  setBackendOptions,
  serverRunning,
  setServerRunning,
  setActiveModel,
  textSettings,
  setTextSettings,
  speechSettings,
  setSpeechSettings,
  ttsSettings,
  setTtsSettings,
  showAlert = async ({ message }) => window.alert(message),
  showConfirm = async ({ message }) => window.confirm(message),
  health,
  cleanupItems,
  isReadinessBusy,
  refreshReadiness,
  copyDiagnostics,
  cleanupSafeItems,
  diagnosticsCopied,
  theme,
  setTheme,
  fontSize,
  setFontSize,
  reduceMotion = false,
  setReduceMotion,
  preferredModel = "",
  setPreferredModel,
  workFolder = "",
  setWorkFolder,
  language = "en",
}) {
  const [llmStatus, setLlmStatus] = useState({ ready: false, settings: {} });
  const [llmBackends, setLlmBackends] = useState({ available: [], candidates: [] });
  const [llmStats, setLlmStats] = useState({ benchmarks: [] });
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [centralFolders, setCentralFolders] = useState(null);
  const [centralDraft, setCentralDraft] = useState({ modelsFolder: "", exportFolder: "" });
  const [centralBusy, setCentralBusy] = useState(false);
  const [measurements, setMeasurements] = useState([]);
  const [measurementsError, setMeasurementsError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getStudioFolders()
      .then((payload) => {
        if (cancelled || !payload?.folders) return;
        setCentralFolders(payload.folders);
        setCentralDraft({
          modelsFolder: payload.folders.modelsFolder,
          exportFolder: payload.folders.exportFolder,
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const refreshMeasurements = useCallback(async () => {
    try {
      setMeasurements(await getMeasurementHistory());
      setMeasurementsError("");
    } catch (err) {
      setMeasurementsError(err.message || String(err));
    }
  }, []);

  useEffect(() => { refreshMeasurements(); }, [refreshMeasurements]);

  const handleSaveCentralSettings = async () => {
    if (centralBusy) return;
    setCentralBusy(true);
    try {
      const result = await saveStudioFolders(centralDraft);
      await saveUiSettings({ ...collectUiSettings(), language, theme });
      setCentralFolders(result.folders);
      setCentralDraft({
        modelsFolder: result.folders.modelsFolder,
        exportFolder: result.folders.exportFolder,
      });
      showAlert({
        title: tr("Settings saved"),
        message: result.modelsUnloaded
          ? tr("The new folders are active. The text model was unloaded because its folder changed.")
          : tr("The folders, language and theme are saved in app/config/ui-settings.json."),
      });
    } catch (err) {
      showAlert({ title: tr("Settings not saved"), message: err.message || String(err), danger: true });
    } finally {
      setCentralBusy(false);
    }
  };
  const handleResetSavedSettings = async () => {
    if (centralBusy) return;
    const ok = await showConfirm({
      title: tr("Reset all settings?"),
      message: tr("Theme, preferred model, context size and work folder go back to their defaults. Other settings are kept."),
      confirmLabel: tr("Reset"),
      cancelLabel: tr("Cancel"),
      danger: true,
    });
    if (!ok) return;
    setCentralBusy(true);
    try {
      await resetUiSettings();
      const systemTheme = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
      try {
        localStorage.removeItem("theme");
        localStorage.removeItem("selectedLlmModel");
        localStorage.removeItem("codeAgentWorkspace");
      } catch (_) {}
      setTheme?.(systemTheme);
      setPreferredModel?.("");
      setWorkFolder?.("");
      const nextTextSettings = { ...(textSettings || {}), contextSize: 0 };
      setTextSettings?.(nextTextSettings);
      window.dispatchEvent(new CustomEvent("studio:settings-reset"));
      await saveUiSettings({
        ...collectUiSettings(),
        theme: systemTheme,
        preferredModel: "",
        workFolder: "",
        textSettings: nextTextSettings,
      });
      await showAlert({
        title: tr("Settings reset"),
        message: tr("Theme, preferred model, context size and work folder are back to their defaults."),
      });
    } catch (err) {
      await showAlert({ title: tr("Reset failed"), message: err.message || String(err), danger: true });
    } finally {
      setCentralBusy(false);
    }
  };

  const [backendDownload, setBackendDownload] = useState({
    active: false,
    backendId: "",
    progress: 0,
    speed: "",
    error: null,
  });

  const [pendingTextSettings, setPendingTextSettings] = useState(textSettings || {});

  useEffect(() => {
    if (textSettings) {
      setPendingTextSettings(textSettings);
    }
  }, [textSettings]);

  const EDITABLE_TEXT_KEYS = [
    "systemPrompt", "contextSize", "temperature", "responseTokenMode", 
    "maxTokens", "seed", "performanceProfile", "threads", 
    "gpuLayers", "batchSize", "cacheTypeK", "cacheTypeV", "preferredBackend"
  ];

  const hasPendingChanges = textSettings && pendingTextSettings && EDITABLE_TEXT_KEYS.some(key => {
    return pendingTextSettings[key] !== textSettings[key];
  });

  const handleSaveTextSettings = async () => {
    try {
      setTextSettings(pendingTextSettings);
      if (llmStatus.ready) {
        await stopLlm();
        setLlmStatus((prev) => ({ ...prev, ready: false, running: false }));
        showAlert({
          title: "Settings Saved & Applied",
          message: "Text settings saved successfully. The running text model has been unloaded to apply these changes."
        });
      } else {
        showAlert({
          title: "Settings Saved",
          message: "Text settings saved successfully."
        });
      }
    } catch (err) {
      showAlert({
        title: "Save Failed",
        message: err.message || String(err),
        danger: true
      });
    }
  };

  const [expandedSections, setExpandedSections] = useState(() => {
    return {
      profiles: localStorage.getItem("settings_section_profiles") !== "false",
      appearance: localStorage.getItem("settings_section_appearance") === "true",
      image: localStorage.getItem("settings_section_image") === "true",
      text: localStorage.getItem("settings_section_text") === "true",
      speech: localStorage.getItem("settings_section_speech") === "true",
      tts: localStorage.getItem("settings_section_tts") === "true",
      backup: localStorage.getItem("settings_section_backup") === "true",
      storage: localStorage.getItem("settings_section_storage") !== "false",
      network: localStorage.getItem("settings_section_network") === "true",
      update: localStorage.getItem("settings_section_update") === "true",
    };
  });

  const toggleSection = (section) => {
    setExpandedSections((prev) => {
      const nextState = !prev[section];
      localStorage.setItem(`settings_section_${section}`, String(nextState));
      return { ...prev, [section]: nextState };
    });
  };

  // ─── Backup & Restore ───
  const [backupInfo, setBackupInfo] = useState(null);
  const [profileInfo, setProfileInfo] = useState(null);
  // ─── Storage on the USB key ───
  const [storageInfo, setStorageInfo] = useState(null);
  const [storageBusy, setStorageBusy] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [backupBusy, setBackupBusy] = useState("");
  // ─── Profiles & users ───
  const [newProfileName, setNewProfileName] = useState("");
  const [renamingId, setRenamingId] = useState("");
  const [renameDraft, setRenameDraft] = useState("");
  const [profileBusy, setProfileBusy] = useState("");
  const [profileError, setProfileError] = useState("");
  const [restoreFile, setRestoreFile] = useState(null);
  const [restorePreview, setRestorePreview] = useState(null);
  const [restoreResult, setRestoreResult] = useState(null);

  // ─── Phone & network access ───
  const [networkInfo, setNetworkInfo] = useState(null);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [networkError, setNetworkError] = useState("");

  const loadStorage = useCallback(async () => {
    setStorageBusy(true);
    setStorageError("");
    try {
      const info = await getStorageReport();
      setStorageInfo(info);
    } catch (err) {
      setStorageError(err.message || tr("Could not read the free space of this key."));
    } finally {
      setStorageBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!expandedSections.storage) return undefined;
    loadStorage();
    return undefined;
  }, [expandedSections.storage, profileInfo?.profile?.id, loadStorage]);

  useEffect(() => {
    if (!expandedSections.network) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const info = await getNetworkAccess();
        if (!cancelled) { setNetworkInfo(info); setNetworkError(""); }
      } catch (err) {
        if (!cancelled) setNetworkError(err.message || tr("Could not read the network status."));
      }
    })();
    return () => { cancelled = true; };
  }, [expandedSections.network]);

  const handleToggleNetwork = async () => {
    if (!networkInfo || networkBusy) return;
    const enabled = !networkInfo.enabled;
    const ok = await showConfirm({
      title: enabled ? tr("Allow access from your network?") : tr("Turn off phone access?"),
      message: enabled
        ? tr("The studio will accept connections from this Wi-Fi. A 6-digit code is required, and remote devices cannot open a terminal, install plugins or export backups.")
        : tr("Phones and tablets will lose access immediately. This computer keeps working."),
      confirmLabel: enabled ? tr("Allow") : tr("Turn off"),
      danger: !enabled,
    });
    if (!ok) return;
    setNetworkBusy(true);
    setNetworkError("");
    try {
      const info = await setNetworkAccess(enabled);
      setNetworkInfo(info);
    } catch (err) {
      setNetworkError(err.message || tr("Could not change the network access."));
    } finally {
      setNetworkBusy(false);
    }
  };

  const handleToggleLocalOnly = async () => {
    if (!networkInfo || networkBusy) return;
    const enabled = !networkInfo.localOnly;
    const ok = await showConfirm({
      title: enabled ? tr("Turn on local-only mode?") : tr("Turn off local-only mode?"),
      message: enabled
        ? tr("The studio will answer only on 127.0.0.1 and ask for a random access token. The link and token appear in the console. Phone access is turned off. You can keep using this page.")
        : tr("The token check stops. The studio still answers only on 127.0.0.1 until you turn on phone access."),
      confirmLabel: enabled ? tr("Turn on") : tr("Turn off"),
      danger: false,
    });
    if (!ok) return;
    setNetworkBusy(true);
    setNetworkError("");
    try {
      setNetworkInfo(await setLocalOnlyMode(enabled));
      if (enabled) {
        await showAlert({
          title: tr("Local-only mode is on"),
          message: tr("Open the token link shown in the server console. Other devices on the network cannot reach the studio."),
        });
      }
    } catch (err) {
      setNetworkError(err.message || tr("Could not change the local-only mode."));
    } finally {
      setNetworkBusy(false);
    }
  };

  const handleRotateNetworkCode = async () => {
    if (networkBusy) return;
    const ok = await showConfirm({
      title: tr("Create a new access code?"),
      message: tr("Every phone or tablet signed in with the old code will be signed out."),
      confirmLabel: tr("New code"),
      danger: true,
    });
    if (!ok) return;
    setNetworkBusy(true);
    setNetworkError("");
    try {
      setNetworkInfo(await rotateNetworkCode());
    } catch (err) {
      setNetworkError(err.message || tr("Could not create a new code."));
    } finally {
      setNetworkBusy(false);
    }
  };

  const handleForgetNetworkDevices = async () => {
    if (networkBusy) return;
    const ok = await showConfirm({
      title: tr("Forget all devices?"),
      message: tr("Every phone or tablet signed in will need the current access code again. The code itself does not change."),
      confirmLabel: tr("Forget all devices"),
      danger: true,
    });
    if (!ok) return;
    setNetworkBusy(true);
    setNetworkError("");
    try {
      setNetworkInfo(await forgetNetworkDevices());
    } catch (err) {
      setNetworkError(err.message || tr("Could not forget the devices."));
    } finally {
      setNetworkBusy(false);
    }
  };

  // ─── Updates & version ───
  const [updateInfo, setUpdateInfo] = useState(null);
  const [updateCheck, setUpdateCheck] = useState(null);
  const [updatePending, setUpdatePending] = useState(null);
  const [updateBusy, setUpdateBusy] = useState("");
  const [updateError, setUpdateError] = useState("");

  useEffect(() => {
    if (!expandedSections.update) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [info, status] = await Promise.all([getVersionInfo(), getUpdateStatus()]);
        if (cancelled) return;
        setUpdateInfo(info);
        setUpdatePending(status?.pending || null);
        setUpdateError("");
      } catch (err) {
        if (!cancelled) setUpdateError(err.message || tr("Could not read the studio version."));
      }
    })();
    return () => { cancelled = true; };
  }, [expandedSections.update]);

  const handleCheckForUpdates = async () => {
    setUpdateBusy("check");
    setUpdateError("");
    try {
      setUpdateCheck(await checkForUpdates({ force: true }));
    } catch (err) {
      setUpdateError(err.message || "The update check failed.");
    } finally {
      setUpdateBusy("");
    }
  };

  const handleInstallUpdate = async () => {
    setUpdateBusy("install");
    setUpdateError("");
    try {
      const result = await applyUpdate();
      if (result?.ok) {
        setUpdatePending(result);
        setUpdateCheck(null);
      } else {
        setUpdateError(result?.error || "The update could not be installed.");
      }
    } catch (err) {
      setUpdateError(err.message || "The update could not be installed.");
    } finally {
      setUpdateBusy("");
    }
  };

  const loadBackupInfo = useCallback(async () => {
    try {
      setBackupInfo(await getBackupInfo());
    } catch (_) {
      setBackupInfo(null);
    }
  }, []);

  const loadProfileInfo = useCallback(async () => {
    try {
      setProfileInfo(await getProfileInfo());
    } catch (_) {
      setProfileInfo(null);
    }
  }, []);

  useEffect(() => {
    loadBackupInfo();
    loadProfileInfo();
  }, [loadBackupInfo, loadProfileInfo]);

  const handleExportBackup = useCallback(async (scope) => {
    setBackupBusy(`export-${scope}`);
    try {
      const { blob, filename } = await exportBackup(scope, { uiSettings: collectUiSettings() });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showAlert({ title: "Backup Created", message: `Saved ${filename}. Keep this file somewhere safe — you can restore it on any machine running the studio.` });
    } catch (err) {
      showAlert({ title: "Backup Failed", message: err.message || String(err), danger: true });
    } finally {
      setBackupBusy("");
    }
  }, [showAlert]);

  const handleSelectRestoreFile = useCallback(async (file) => {
    setRestoreFile(file || null);
    setRestorePreview(null);
    setRestoreResult(null);
    if (!file) return;
    setBackupBusy("inspect");
    try {
      setRestorePreview(await importBackup(file, { dryRun: true }));
    } catch (err) {
      setRestoreFile(null);
      showAlert({ title: "Invalid Backup", message: err.message || String(err), danger: true });
    } finally {
      setBackupBusy("");
    }
  }, [showAlert]);

  const handleRestoreBackup = useCallback(async () => {
    if (!restoreFile || !restorePreview) return;
    const ok = await showConfirm({
      title: "Restore Backup?",
      message: `This overwrites ${restorePreview.restoredCount} file(s) in your workspace with the backup contents (settings, histories and saved media). Model weights and backends are never touched. Continue?`,
      confirmLabel: "Restore",
      danger: true,
    });
    if (!ok) return;
    setBackupBusy("restore");
    try {
      const result = await importBackup(restoreFile);
      setRestoreResult(result);
      setRestorePreview(null);
      setRestoreFile(null);
      loadBackupInfo();
      const applied = result.uiSettings ? applyUiSettings(result.uiSettings) : [];
      showAlert({
        title: "Backup Restored",
        message: `${result.restoredCount} file(s) restored${applied.length ? ` and ${applied.length} interface setting(s) applied` : ""}. Reload the studio (F5) to see the restored conversations and settings.${Array.isArray(result.models) && result.models.length ? `\n\nThis backup lists ${result.models.length} model(s). Download them again in Model Manager; the weights stay out of the backup to save space.` : ""}`,
      });
    } catch (err) {
      showAlert({ title: "Restore Failed", message: err.message || String(err), danger: true });
    } finally {
      setBackupBusy("");
    }
  }, [restoreFile, restorePreview, showAlert, showConfirm, loadBackupInfo]);

  // ─── Profiles & users ───
  const handleCreateProfile = useCallback(async () => {
    const name = newProfileName.trim();
    if (!name || profileBusy) return;
    setProfileBusy("create");
    setProfileError("");
    try {
      await createProfile(name);
      setNewProfileName("");
      await loadProfileInfo();
    } catch (err) {
      setProfileError(err.message || String(err));
    } finally {
      setProfileBusy("");
    }
  }, [newProfileName, profileBusy, loadProfileInfo]);

  const handleRenameProfile = useCallback(async (id) => {
    const next = renameDraft.trim();
    if (!next || profileBusy) return;
    if (next === id) {
      setRenamingId("");
      setRenameDraft("");
      return;
    }
    setProfileBusy(`rename-${id}`);
    setProfileError("");
    try {
      const result = await renameProfile(id, next);
      const active = result?.active;
      setRenamingId("");
      setRenameDraft("");
      await loadProfileInfo();
      // The active profile keeps its data but lives in a new folder now.
      if (active && active === result?.renamed?.id) window.location.reload();
    } catch (err) {
      setProfileError(err.message || String(err));
    } finally {
      setProfileBusy("");
    }
  }, [renameDraft, profileBusy, loadProfileInfo]);

  const handleDeleteProfile = useCallback(async (profile) => {
    if (profileBusy) return;
    const ok = await showConfirm({
      title: tr("Delete this profile?"),
      message: `"${profile.id}": ${tr("This permanently deletes its conversations, settings and models. Other profiles are not touched. This cannot be undone.")}`,
      confirmLabel: tr("Delete"),
      danger: true,
    });
    if (!ok) return;
    setProfileBusy(`delete-${profile.id}`);
    setProfileError("");
    try {
      await deleteProfile(profile.id);
      await loadProfileInfo();
    } catch (err) {
      setProfileError(err.message || String(err));
    } finally {
      setProfileBusy("");
    }
  }, [profileBusy, showConfirm, loadProfileInfo]);

  const handleSwitchProfile = useCallback(async (id) => {
    if (profileBusy) return;
    setProfileBusy(`switch-${id || "default"}`);
    setProfileError("");
    // Set the guard before the request: the server moves the paths before it
    // answers, so a debounced settings write from this page must already stop.
    prepareProfileReset();
    try {
      const result = await switchProfile(id);
      if (!result?.switched) {
        cancelProfileReset();
        setProfileBusy("");
        return;
      }
      // Drop the old browser mirror and make the pagehide handlers stand down,
      // then load every screen from the new profile folders.
      window.location.reload();
    } catch (err) {
      cancelProfileReset();
      setProfileError(err.message || String(err));
      setProfileBusy("");
    }
  }, [profileBusy]);

  const handleRestoreAutoBackup = useCallback(async (item) => {
    if (backupBusy) return;
    const ok = await showConfirm({
      title: tr("Restore this automatic backup?"),
      message: `${tr("Conversations and settings go back to")} ${item.day}. ${tr("Files created after that day are replaced. Model weights are never touched.")}`,
      confirmLabel: tr("Restore"),
      danger: true,
    });
    if (!ok) return;
    setBackupBusy(`auto-${item.filename}`);
    try {
      const result = await restoreAutoBackup(item.filename);
      await loadBackupInfo();
      showAlert({
        title: tr("Backup Restored"),
        message: `${result.restoredCount} ${tr("file(s) restored from")} ${item.day}. ${tr("Reload the studio (F5) to see the restored conversations.")}`,
      });
    } catch (err) {
      showAlert({ title: tr("Restore Failed"), message: err.message || String(err), danger: true });
    } finally {
      setBackupBusy("");
    }
  }, [backupBusy, showConfirm, showAlert, loadBackupInfo]);

  useEffect(() => {
    let cancelled = false;
    const fetchLlmStatus = async () => {
      try {
        const status = await getLlmStatus();
        if (!cancelled) setLlmStatus(status);
      } catch (_) {}
      try {
        const [backends, stats] = await Promise.all([getLlmBackends(), getLlmStats()]);
        if (!cancelled) {
          setLlmBackends(backends);
          setLlmStats(stats);
        }
      } catch (_) {}
    };
    fetchLlmStatus();
    const interval = setInterval(fetchLlmStatus, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const isSD15OrCustom = activeModel ? isSD15OrCustomModel(activeModel) : false;
  const isOpenVinoNpu = constraints.backendType === "openvino-npu";
  const supportsThinking = Boolean(llmStatus.ready && llmStatus.settings?.supportsThinking);
  const availableBackends = backendOptions?.options?.length
    ? backendOptions.options
    : [{ id: "cpu", label: "CPU", available: true }];
  const unavailableBackends = Array.isArray(backendOptions?.unavailable)
    ? backendOptions.unavailable.filter((backend) => !availableBackends.some((available) => available.id === backend.id))
    : [];
  const visibleBackends = [...availableBackends, ...unavailableBackends.map((backend) => ({ ...backend, available: false }))];

  const refreshBackendOptions = useCallback(async () => {
    if (typeof setBackendOptions !== "function") return;
    const nextOptions = await getBackendOptions();
    setBackendOptions(nextOptions);
  }, [setBackendOptions]);

  useEffect(() => {
    refreshBackendOptions().catch(() => {});
    const handleFocus = () => refreshBackendOptions().catch(() => {});
    const handleVisibility = () => {
      if (document.visibilityState === "visible") handleFocus();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshBackendOptions]);

  useEffect(() => {
    if (!backendDownload.active) return undefined;
    let cancelled = false;

    const poll = async () => {
      try {
        const progress = await getDownloadProgress();
        if (cancelled) return;
        setBackendDownload((prev) => ({
          ...prev,
          active: Boolean(progress.active),
          progress: Number(progress.progress ?? prev.progress ?? 0),
          speed: progress.speed || prev.speed || "",
          error: progress.error || null,
        }));

        if (!progress.active && !progress.error) {
          await refreshBackendOptions();
        }
      } catch (err) {
        if (!cancelled) {
          setBackendDownload((prev) => ({
            ...prev,
            active: false,
            error: err.message || "Download failed",
          }));
        }
      }
    };

    poll();
    const interval = setInterval(poll, 700);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [backendDownload.active, refreshBackendOptions]);

  const updateConstraint = (key, value) => {
    setConstraints((prev) => ({
      ...prev,
      [key]: value,
      ...(key === "steps"
        ? isOpenVinoNpu
          ? { npuSteps: value }
          : { standardSteps: value }
        : {}),
    }));
  };

  const updateTextSetting = (key, value) => {
    setPendingTextSettings((prev) => {
      const updated = { ...prev, [key]: value };
      
      // If the user selected a preset performance profile, apply its hardware parameters
      if (key === "performanceProfile") {
        const presets = specs?.recommended_text_settings;
        if (presets) {
          let preset = null;
          if (value === "potato") preset = presets.low;
          else if (value === "balanced") preset = presets.mid;
          else if (value === "high") preset = presets.high;
          
          if (preset) {
            Object.assign(updated, {
              contextSize: preset.contextSize,
              threads: preset.threads,
              gpuLayers: preset.gpuLayers,
              cacheTypeK: preset.cacheTypeK,
              cacheTypeV: preset.cacheTypeV,
              flashAttn: preset.flashAttn,
              mlock: preset.mlock,
              mmap: preset.mmap,
              cachePrompt: preset.cachePrompt,
              batchSize: preset.batchSize,
              ubatchSize: preset.ubatchSize,
            });
          }
        }
      } else {
        // If the user manually overrides any performance-related setting, auto-switch profile to "custom"
        const isPerformanceKey = [
          "contextSize", "threads", "gpuLayers", "cacheTypeK", "cacheTypeV",
          "flashAttn", "mlock", "mmap", "cachePrompt", "batchSize", "ubatchSize"
        ].includes(key);
        
        if (isPerformanceKey) {
          updated.performanceProfile = "custom";
        }
      }
      
      return updated;
    });
  };

  const updateSpeechSetting = (key, value) => {
    setSpeechSettings((prev) => ({
      ...prev,
      [key]: value
    }));
  };

  const updateTtsSetting = (key, value) => {
    setTtsSettings((prev) => ({
      ...prev,
      [key]: value
    }));
  };

  const buildTextStartOptions = (settings) => ({
    threads: settings?.threads || specs?.cpu_cores_physical || 4,
    contextSize: settings?.contextSize ?? 0,
    gpuLayers: settings?.gpuLayers ?? -1,
    enableThinking: settings?.enableThinking === true,
    flashAttn: settings?.flashAttn,
    cacheTypeK: settings?.cacheTypeK,
    cacheTypeV: settings?.cacheTypeV,
    mlock: settings?.mlock,
    mmap: settings?.mmap,
    cachePrompt: settings?.cachePrompt,
    defragThold: settings?.defragThold,
    batchSize: settings?.batchSize,
    ubatchSize: settings?.ubatchSize,
    performanceProfile: settings?.performanceProfile,
    preferredBackend: settings?.preferredBackend,
  });

  const handleBenchmarkTextBackend = async () => {
    const model = llmStatus.settings?.model;
    if (!model) {
      showAlert({ title: "No Text Model Loaded", message: "Load a GGUF text model before benchmarking.", danger: true });
      return;
    }
    setBenchmarkBusy(true);
    try {
      const result = await benchmarkLlm(model, {
        contextSize: Math.min(2048, Number(pendingTextSettings?.contextSize) || 2048),
        gpuLayers: pendingTextSettings?.gpuLayers ?? -1,
        includeCpu: true,
      });
      const winner = result.winner;
      showAlert({
        title: winner ? "Benchmark Complete" : "Benchmark Finished",
        message: winner
          ? `Fastest backend: ${winner.backendMode} at ${Number(winner.predicted_per_second || 0).toFixed(1)} tokens/sec.`
          : "Benchmark finished, but no backend returned usable timing data.",
      });
      const [status, backends, stats] = await Promise.all([getLlmStatus(), getLlmBackends(true), getLlmStats()]);
      setLlmStatus(status);
      setLlmBackends(backends);
      setLlmStats(stats);
    } catch (err) {
      showAlert({ title: "Benchmark Failed", message: err.message || String(err), danger: true });
    } finally {
      setBenchmarkBusy(false);
    }
  };

  const handleThinkingToggle = async (enabled) => {
    const nextSettings = { ...pendingTextSettings, enableThinking: enabled };

    let status = null;
    try {
      status = await getLlmStatus();
    } catch (_) {}
    if (!status?.ready || !status?.settings?.model) {
      setPendingTextSettings(nextSettings);
      setTextSettings(nextSettings);
      return;
    }

    const reload = await showConfirm({
      title: enabled ? "Reload With DeepThink?" : "Reload Without DeepThink?",
      message: "Changing DeepThink requires reloading the text model before it affects new replies. Reload now, or skip and keep the currently loaded model as-is?",
      confirmLabel: "Reload",
      cancelLabel: "Skip",
    });
    if (!reload) return;

    try {
      setPendingTextSettings(nextSettings);
      setTextSettings(nextSettings);
      await stopLlm();
      await startLlm(status.settings.model, buildTextStartOptions(nextSettings));
    } catch (err) {
      await showAlert({
        title: "Reload Failed",
        message: err.message || String(err),
        danger: true,
      });
    }
  };

  const handleAspectRatioChange = (ratio, sizeType) => {
    if (isOpenVinoNpu && ratio !== "1:1") return;
    const isSDXL = sizeType === "sdxl" && !isSD15OrCustom;
    const selected = ASPECT_RATIOS.find((r) => r.id === ratio);
    if (selected) {
      let w = isSDXL ? selected.sdxl_width : selected.width;
      let h = isSDXL ? selected.sdxl_height : selected.height;
      if (isOpenVinoNpu) {
        const size = constraints.width >= 1024 ? 1024 : 512;
        w = size;
        h = size;
      } else if (isSD15OrCustom) {
        if (w > h) {
          h = Math.round((h * 512) / w);
          w = 512;
        } else {
          w = Math.round((w * 512) / h);
          h = 512;
        }
        w = Math.round(w / 64) * 64;
        h = Math.round(h / 64) * 64;
      }
      updateConstraint("width", w);
      updateConstraint("height", h);
    }
  };

  const handleBackendChange = async (backendType) => {
    const currentBackend = constraints.backendType || "cpu";
    if (backendType === currentBackend) return;

    const switchesAccelerator =
      (currentBackend === "openvino-npu" && backendType !== "openvino-npu") ||
      (currentBackend !== "openvino-npu" && backendType === "openvino-npu");

    if (serverRunning && switchesAccelerator) {
      const leavingNpu = currentBackend === "openvino-npu";
      const confirmed = await showConfirm({
        title: leavingNpu ? "Unload NPU Model?" : "Unload Model?",
        message: leavingNpu
          ? "The OpenVINO NPU model must be unloaded before switching to the standard backend."
          : "The active model must be unloaded before switching to the OpenVINO NPU backend.",
        confirmLabel: "Unload",
        cancelLabel: "Cancel",
        danger: true,
      });
      if (!confirmed) return;

      try {
        await stopServer();
        setServerRunning(false);
        setActiveModel(null);
      } catch (err) {
        await showAlert({
          title: "Unload Failed",
          message: err.message || String(err),
          danger: true,
        });
        return;
      }
    }

    setConstraints((prev) => ({
      ...prev,
      backendType,
      useGpu: backendType !== "cpu",
      steps: backendType === "openvino-npu"
        ? Math.max(1, Math.min(8, prev.npuSteps || 4))
        : Math.max(1, Math.min(60, prev.standardSteps || 20)),
      ...(backendType === "openvino-npu"
        ? {
            width: prev.width >= 1024 ? 1024 : 512,
            height: prev.width >= 1024 ? 1024 : 512,
          }
        : {}),
    }));
  };

  const handleBackendDownload = async (backend) => {
    if (!backend?.id || backendDownload.active) return;
    try {
      setBackendDownload({
        active: true,
        backendId: backend.id,
        progress: 0,
        speed: "Starting",
        error: null,
      });
      await downloadBackend(backend.id);
    } catch (err) {
      setBackendDownload({
        active: false,
        backendId: backend.id,
        progress: 0,
        speed: "",
        error: err.message || "Download failed",
      });
      await showAlert({
        title: "Backend Download Failed",
        message: err.message || "Could not start backend download.",
        danger: true,
      });
    }
  };

  // ─── Image Settings ───
  const renderImageSettings = () => (
    <>
      <SectionHeader 
        icon={Image} 
        title={translate("settings.image")} 
        count={4}
        color="#3b82f6"
        isExpanded={expandedSections.image}
        onToggle={() => toggleSection("image")}
      />
      
      {expandedSections.image && (
        <div className="settings-expanded-content">
          <div className="settings-two-column">
        {/* Left Column */}
        <div className="settings-column">
          {/* Size & Shape */}
          <div className="settings-subsection">
            <div className="settings-subsection-title">
              <Crop size={16} />
              Size & Shape
            </div>
            <div className="m3-field-group">
              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Resolution</span>
                  <span className="settings-value-badge">
                    {constraints.width >= 1024 ? "SDXL" : "SD 1.5"}
                  </span>
                </div>
                <div className="m3-segmented-button">
                  {["sd15", "sdxl"].map((mode) => (
                    <button
                      key={mode}
                      className={`m3-segment-item ${(constraints.width >= 1024 ? "sdxl" : "sd15") === mode ? "active" : ""}`}
                      onClick={() => {
                        const ratio = ASPECT_RATIOS.find(r => {
                          const rw = constraints.width >= 1024 ? r.sdxl_width : r.width;
                          const rh = constraints.height >= 1024 ? r.sdxl_height : r.height;
                          return Math.abs(rw - constraints.width) < 10 && Math.abs(rh - constraints.height) < 10;
                        })?.id || "1:1";
                        handleAspectRatioChange(ratio, mode);
                      }}
                      disabled={isSD15OrCustom && mode === "sdxl"}
                    >
                      {mode === "sd15" ? "512px" : "1024px"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Aspect Ratio</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px" }}>
                  {ASPECT_RATIOS.map((ratio) => {
                    const isSDXL = constraints.width >= 1024 && !isSD15OrCustom;
                    const rw = isSDXL ? ratio.sdxl_width : ratio.width;
                    const rh = isSDXL ? ratio.sdxl_height : ratio.height;
                    const isActive = Math.abs(constraints.width - rw) < 10 && Math.abs(constraints.height - rh) < 10;
                    return (
                      <button
                        key={ratio.id}
                        className={`m3-btn ${isActive ? "m3-btn-filled" : "m3-btn-outlined"}`}
                        onClick={() => handleAspectRatioChange(ratio.id, isSDXL ? "sdxl" : "sd15")}
                        disabled={isOpenVinoNpu && ratio.id !== "1:1"}
                        style={{ fontSize: "0.8rem", padding: "10px 4px", height: "auto" }}
                      >
                        <div style={{ fontWeight: 700 }}>{ratio.id}</div>
                        <div style={{ fontSize: "0.7rem", opacity: 0.8, marginTop: "2px" }}>
                          {rw}×{rh}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div className="m3-text-field">
                  <label className="m3-text-field-label" htmlFor="settings-image-width">Width</label>
                  <input
                    id="settings-image-width"
                    type="number"
                    className="m3-input"
                    value={constraints.width}
                    onChange={(e) => updateConstraint("width", normalizeImageDimension(e.target.value, constraints.width))}
                    min="64"
                    max="2048"
                    step="64"
                  />
                </div>
                <div className="m3-text-field">
                  <label className="m3-text-field-label" htmlFor="settings-image-height">Height</label>
                  <input
                    id="settings-image-height"
                    type="number"
                    className="m3-input"
                    value={constraints.height}
                    onChange={(e) => updateConstraint("height", normalizeImageDimension(e.target.value, constraints.height))}
                    min="64"
                    max="2048"
                    step="64"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Quality & Speed */}
          <div className="settings-subsection">
            <div className="settings-subsection-title">
              <Sliders size={16} />
              Quality & Speed
            </div>
            <div className="m3-field-group">
              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Detail Steps</span>
                  <span className="settings-value-badge">{constraints.steps}</span>
                </div>
                <input
                  type="range"
                  className="m3-slider"
                  aria-label="Detail Steps"
                  value={constraints.steps}
                  onChange={(e) => updateConstraint("steps", parseInt(e.target.value))}
                  min="1"
                  max={isOpenVinoNpu ? "8" : "60"}
                  style={getSliderStyle(constraints.steps, 1, isOpenVinoNpu ? 8 : 60)}
                />
                <span className="settings-option-desc">
                  {isOpenVinoNpu
                    ? "LCM OpenVINO: 1-8 fast steps"
                    : "More steps = sharper details, longer time"}
                </span>
              </div>

              <div className="m3-text-field">
                <label className="m3-text-field-label" htmlFor="settings-image-seed">Random Seed</label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    id="settings-image-seed"
                    type="number"
                    className="m3-input"
                    value={constraints.seed}
                    onChange={(e) => updateConstraint("seed", parseInt(e.target.value) || -1)}
                    placeholder="-1 for random"
                    style={{ flex: 1 }}
                  />
                  <button
                    className="m3-btn m3-btn-tonal"
                    onClick={() => updateConstraint("seed", -1)}
                  >
                    Random
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="settings-column">
          {/* Memory Optimizations */}
          <div className="settings-subsection">
            <div className="settings-subsection-title">
              <SlidersHorizontal size={16} />
              Memory Optimizations
            </div>
            <div className="m3-field-group">
              <PremiumToggle
                checked={constraints.vaeTiling}
                onChange={(v) => updateConstraint("vaeTiling", v)}
                label="VAE Tiling"
                description="Process image in tiles to save VRAM"
              />
              <PremiumToggle
                checked={constraints.vaeOnCpu}
                onChange={(v) => updateConstraint("vaeOnCpu", v)}
                label="VAE on CPU"
                description="Run decoder on CPU if GPU OOM"
              />
              <PremiumToggle
                checked={constraints.useFlashAttn}
                onChange={(v) => updateConstraint("useFlashAttn", v)}
                label="Flash Attention"
                description="Faster attention with less memory"
              />
            </div>
          </div>

          {/* Backend & Acceleration */}
          <div className="settings-subsection">
            <div className="settings-subsection-title">
              <Monitor size={16} />
              Backend & Acceleration
            </div>
            <div className="m3-field-group">
              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Accelerator</span>
                </div>
                <div className="m3-segmented-button" style={{ flexWrap: "wrap" }}>
                  {visibleBackends.map((b) => {
                    const isAvailable = b.available !== false;
                    const isDownloading = backendDownload.active && backendDownload.backendId === b.id;
                    return (
                    <button
                      key={b.id}
                      className={`m3-segment-item ${constraints.backendType === b.id ? "active" : ""} ${!isAvailable ? "disabled" : ""}`}
                      onClick={() => isAvailable && handleBackendChange(b.id)}
                      disabled={!isAvailable}
                      title={!isAvailable ? b.reason : undefined}
                      style={{ flex: "1 1 auto", minWidth: "80px" }}
                    >
                      {isDownloading ? `${Math.max(0, Math.min(100, Math.round(backendDownload.progress)))}%` : b.label}
                    </button>
                    );
                  })}
                </div>
                {unavailableBackends.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "10px" }}>
                    {unavailableBackends.map((backend) => {
                      const isDownloading = backendDownload.active && backendDownload.backendId === backend.id;
                      const progress = Math.max(0, Math.min(100, Math.round(backendDownload.progress || 0)));
                      return (
                        <div
                          key={`download-${backend.id}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px",
                            padding: "10px",
                            border: "1px solid var(--md-sys-color-outline-variant)",
                            borderRadius: "8px",
                            background: "var(--md-sys-color-surface-container-low)",
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 700, color: "var(--md-sys-color-on-surface)" }}>
                              {backend.label}
                            </div>
                            <div className="settings-option-desc" title={backendDownload.error || backend.reason}>
                              {isDownloading
                                ? `${progress}% ${backendDownload.speed ? `- ${backendDownload.speed}` : ""}`
                                : backendDownload.error && backendDownload.backendId === backend.id
                                  ? backendDownload.error
                                  : backend.reason}
                            </div>
                            {isDownloading && (
                              <div className="model-progress-bar" style={{ marginTop: "6px" }}>
                                <div
                                  className="model-progress-fill"
                                  style={{
                                    width: `${progress}%`,
                                    transition: "width 0.2s ease",
                                  }}
                                />
                              </div>
                            )}
                          </div>
                          <button
                            className="m3-btn m3-btn-tonal"
                            onClick={() => handleBackendDownload(backend)}
                            disabled={backendDownload.active}
                            style={{ flexShrink: 0 }}
                          >
                            {isDownloading ? <RefreshCw className="progress-spinner" size={14} /> : <DownloadCloud size={14} />}
                            <span>{isDownloading ? "Downloading" : "Download"}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
          </div>
        </div>
      )}
    </>
  );

  // ─── Text Settings ───
  const renderTextSettings = () => (
    <>
      <SectionHeader 
        icon={Type} 
        title={translate("settings.text")} 
        count={5}
        color="#8b5cf6"
        isExpanded={expandedSections.text}
        onToggle={() => toggleSection("text")}
      />
      
      {expandedSections.text && (
        <div className="settings-expanded-content">
          <div className="settings-two-column">
        {/* Left Column */}
        <div className="settings-column">
          {/* Model & Context */}
          <div className="settings-subsection">
            <div className="settings-subsection-title">
              <MessageSquare size={16} />
              Model & Context
            </div>
            <div className="m3-field-group">
              <div className="m3-text-field">
                <label className="m3-text-field-label" htmlFor="settings-text-system-prompt">System Prompt</label>
                <textarea
                   id="settings-text-system-prompt"
                   className="m3-input"
                   value={pendingTextSettings.systemPrompt || ""}
                   onChange={(e) => updateTextSetting("systemPrompt", e.target.value)}
                   placeholder="Enter system prompt..."
                   rows={3}
                   style={{ resize: "vertical", minHeight: "60px" }}
                />
                <span className="settings-option-desc" style={{ marginTop: "4px", display: "block" }}>
                  Defines assistant personality/instructions. (Recommended: Default)
                </span>
              </div>

              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Context Size</span>
                  <span className="settings-value-badge">{pendingTextSettings.contextSize || 0}</span>
                </div>
                <input
                  type="range"
                  className="m3-slider"
                  aria-label="Context Size"
                  value={pendingTextSettings.contextSize || 0}
                  onChange={(e) => updateTextSetting("contextSize", parseInt(e.target.value))}
                  min="0"
                  max="32768"
                  step="512"
                  style={getSliderStyle(pendingTextSettings.contextSize || 0, 0, 32768)}
                />
                <span className="settings-option-desc">
                  Model memory limit. 0 uses default limit. (Recommended: 0)
                </span>
              </div>
            </div>
          </div>

          {/* Generation Parameters */}
          <div className="settings-subsection">
            <div className="settings-subsection-title">
              <Settings2 size={16} />
              Generation Parameters
            </div>
            <div className="m3-field-group">
              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Temperature</span>
                  <span className="settings-value-badge">{pendingTextSettings.temperature}</span>
                </div>
                <input
                  type="range"
                  className="m3-slider"
                  aria-label="Temperature"
                  value={pendingTextSettings.temperature}
                  onChange={(e) => updateTextSetting("temperature", parseFloat(e.target.value))}
                  min="0"
                  max="2"
                  step="0.1"
                  style={getSliderStyle(pendingTextSettings.temperature, 0, 2)}
                />
                <span className="settings-option-desc">
                  Controls creativity. Lower = focused & factual, Higher = creative & diverse. (Recommended: 0.7)
                </span>
              </div>


              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Max Response Tokens</span>
                  <span className="settings-value-badge">
                    {(pendingTextSettings.responseTokenMode || "auto") === "auto" ? "Auto" : (pendingTextSettings.maxTokens || 1024)}
                  </span>
                </div>
                <div className="m3-segmented-button" style={{ marginBottom: "10px" }}>
                  {[
                    { id: "auto", label: "Auto" },
                    { id: "manual", label: "Manual" },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      className={`m3-segment-item ${(pendingTextSettings.responseTokenMode || "auto") === mode.id ? "active" : ""}`}
                      onClick={() => updateTextSetting("responseTokenMode", mode.id)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                {(pendingTextSettings.responseTokenMode || "auto") === "manual" ? (
                  <>
                    <input
                      type="range"
                      className="m3-slider"
                      aria-label="Max Response Tokens"
                      value={pendingTextSettings.maxTokens || 1024}
                      onChange={(e) => updateTextSetting("maxTokens", parseInt(e.target.value))}
                      min="64"
                      max="4096"
                      step="64"
                      style={getSliderStyle(pendingTextSettings.maxTokens || 1024, 64, 4096)}
                    />
                    <span className="settings-option-desc">
                      Manual uses the slider value.
                    </span>
                  </>
                ) : (
                  <span className="settings-option-desc">
                    Auto adjusts length dynamically based on context window. (Recommended)
                  </span>
                )}
              </div>

              <div className="m3-text-field">
                <label className="m3-text-field-label" htmlFor="settings-text-seed">Seed</label>
                <input
                  id="settings-text-seed"
                  type="number"
                  className="m3-input"
                  value={pendingTextSettings.seed}
                  onChange={(e) => updateTextSetting("seed", parseInt(e.target.value) || -1)}
                  placeholder="-1"
                />
                <span className="settings-option-desc" style={{ marginTop: "4px", display: "block" }}>
                  Controls repeatability. Use -1 for random, positive integer for identical replies. (Recommended: -1)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="settings-column">
          {/* Performance Profile */}
          <div className="settings-subsection">
            <div className="settings-subsection-title">
              <Gauge size={16} />
              Performance Profile
            </div>
            <div className="m3-field-group">
              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Profile</span>
                </div>
                <div className="m3-segmented-button">
                  {["potato", "balanced", "high", "custom"].map((profile) => (
                    <button
                      key={profile}
                      className={`m3-segment-item ${(pendingTextSettings.performanceProfile || "balanced") === profile ? "active" : ""}`}
                      onClick={() => updateTextSetting("performanceProfile", profile)}
                    >
                      {profile.charAt(0).toUpperCase() + profile.slice(1)}
                    </button>
                  ))}
                </div>
              </div>



              {llmBackends.available?.length > 1 && (
                <div className="m3-slider-group">
                  <div className="m3-slider-header">
                    <span className="m3-slider-label">Text Backend</span>
                  </div>
                  <div className="m3-segmented-button">
                    {llmBackends.available.map((backend) => (
                      <button
                        key={backend.key}
                        className={`m3-segment-item ${(pendingTextSettings.preferredBackend || "auto") === backend.key ? "active" : ""}`}
                        onClick={() => updateTextSetting("preferredBackend", backend.key)}
                      >
                        {backend.key === "cpu" ? "CPU Only" : backend.key.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">CPU Threads</span>
                  <span className="settings-value-badge">{pendingTextSettings.threads || 4}</span>
                </div>
                <input
                  type="range"
                  className="m3-slider"
                  aria-label="CPU Threads"
                  value={pendingTextSettings.threads || 4}
                  onChange={(e) => updateTextSetting("threads", parseInt(e.target.value))}
                  min="1"
                  max={specs?.cpu_cores_logical || 16}
                  style={getSliderStyle(pendingTextSettings.threads || 4, 1, specs?.cpu_cores_logical || 16)}
                />
              </div>

              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">GPU Layers</span>
                  <span className="settings-value-badge">{pendingTextSettings.gpuLayers === -1 ? "All" : pendingTextSettings.gpuLayers}</span>
                </div>
                <input
                  type="range"
                  className="m3-slider"
                  aria-label="GPU Layers"
                  value={pendingTextSettings.gpuLayers === -1 ? 50 : pendingTextSettings.gpuLayers}
                  onChange={(e) => {
                    const val = parseInt(e.target.value);
                    updateTextSetting("gpuLayers", val >= 50 ? -1 : val);
                  }}
                  min="0"
                  max="50"
                  style={getSliderStyle(pendingTextSettings.gpuLayers === -1 ? 50 : pendingTextSettings.gpuLayers, 0, 50)}
                />
                <span className="settings-option-desc">
                  50 = All layers on GPU
                </span>
              </div>

              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">Batch Size</span>
                  <span className="settings-value-badge">{pendingTextSettings.batchSize || 512}</span>
                </div>
                <input
                  type="range"
                  className="m3-slider"
                  aria-label="Batch Size"
                  value={pendingTextSettings.batchSize || 512}
                  onChange={(e) => updateTextSetting("batchSize", parseInt(e.target.value))}
                  min="64"
                  max="2048"
                  step="64"
                  style={getSliderStyle(pendingTextSettings.batchSize || 512, 64, 2048)}
                />
              </div>

              <div className="m3-slider-group">
                <div className="m3-slider-header">
                  <span className="m3-slider-label">KV Cache</span>
                </div>
                <div className="m3-segmented-button">
                  {["q8_0", "f16"].map((type) => (
                    <button
                      key={type}
                      className={`m3-segment-item ${(pendingTextSettings.cacheTypeK || "q8_0") === type ? "active" : ""}`}
                      onClick={() => {
                        updateTextSetting("cacheTypeK", type);
                        updateTextSetting("cacheTypeV", type);
                      }}
                    >
                      {type.toUpperCase()}
                    </button>
                  ))}
                </div>
                <p style={{ margin: "8px 0 0", fontSize: "0.72rem", color: "var(--md-sys-color-outline)", lineHeight: 1.5 }}>
                  q4_0 is disabled. It can produce unreadable answers. Use q8_0 or f16.
                </p>
              </div>

              {hasPendingChanges && (
                <div className="settings-save-bar" style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "16px 20px",
                  background: "color-mix(in srgb, var(--md-sys-color-primary) 10%, var(--bg-card))",
                  border: "1px solid color-mix(in srgb, var(--md-sys-color-primary) 30%, transparent)",
                  borderRadius: "14px",
                  marginTop: "20px",
                  gap: "16px",
                  flexWrap: "wrap",
                  animation: "fadeIn 0.2s ease",
                  width: "100%",
                  boxSizing: "border-box"
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <Brain size={18} style={{ color: "var(--md-sys-color-primary)" }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>Unsaved Text Generation Settings</div>
                      <div style={{ fontSize: "0.85rem", opacity: 0.8, marginTop: "2px" }}>
                        {llmStatus.ready
                          ? "Saving will unload the active text model to apply changes."
                          : "Changes will be applied on the next model load."}
                      </div>
                    </div>
                  </div>
                  <button
                    className="m3-btn m3-btn-filled"
                    onClick={handleSaveTextSettings}
                    style={{
                      background: "var(--md-sys-color-primary)",
                      color: "var(--md-sys-color-on-primary)",
                      border: "none",
                      borderRadius: "10px",
                      padding: "10px 18px",
                      fontWeight: 600,
                      fontSize: "0.85rem",
                      cursor: "pointer",
                      boxShadow: "0 2px 8px color-mix(in srgb, var(--md-sys-color-primary) 30%, transparent)",
                    }}
                  >
                    Save & Apply Changes
                  </button>
                </div>
              )}
            </div>
          </div>


        </div>
          </div>
        </div>
      )}
    </>
  );

  // ─── Speech Settings ───
  const renderSpeechSettings = () => {
    const SPEECH_LANGUAGES = [
      { value: "auto", label: "Auto detect" },
      { value: "en", label: "English" },
      { value: "es", label: "Spanish" },
      { value: "fr", label: "French" },
      { value: "de", label: "German" },
      { value: "it", label: "Italian" },
      { value: "pt", label: "Portuguese" },
      { value: "hi", label: "Hindi" },
      { value: "ja", label: "Japanese" },
      { value: "ko", label: "Korean" },
      { value: "zh", label: "Chinese" },
    ];

    return (
      <>
        <SectionHeader 
          icon={Volume2} 
          title={translate("settings.speech")} 
          count={4}
          color="#10b981"
          isExpanded={expandedSections.speech}
          onToggle={() => toggleSection("speech")}
        />
        
        {expandedSections.speech && (
          <div className="settings-expanded-content">
            <div className="settings-two-column">
              {/* Left Column */}
              <div className="settings-column">
                {/* Speech Parameters */}
                <div className="settings-subsection">
                  <div className="settings-subsection-title">
                    <Volume2 size={16} />
                    Transcription Settings
                  </div>
                  <div className="m3-field-group">
                    <div className="m3-text-field">
                      <label className="m3-text-field-label" htmlFor="settings-speech-backend">Default Backend</label>
                      <select
                        id="settings-speech-backend"
                        className="m3-input"
                        value={speechSettings.backendPreference || "auto"}
                        onChange={(e) => updateSpeechSetting("backendPreference", e.target.value)}
                      >
                        <option value="auto">Auto - GPU if installed</option>
                        <option value="vulkan">Vulkan GPU</option>
                        <option value="metal">Metal GPU</option>
                        <option value="cpu">CPU</option>
                      </select>
                      <span className="settings-option-desc" style={{ marginTop: "4px", display: "block" }}>
                        Auto uses a GPU whisper.cpp backend when its binary exists, then falls back to CPU.
                      </span>
                    </div>

                    <div className="m3-text-field">
                      <label className="m3-text-field-label" htmlFor="settings-speech-language">Default Language</label>
                      <select 
                        id="settings-speech-language"
                        className="m3-input" 
                        value={speechSettings.language || "auto"} 
                        onChange={(e) => updateSpeechSetting("language", e.target.value)}
                      >
                        {SPEECH_LANGUAGES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <span className="settings-option-desc" style={{ marginTop: "4px", display: "block" }}>
                        Default language for transcribing audio. (Recommended: Auto detect)
                      </span>
                    </div>

                    <div className="m3-slider-group">
                      <div className="m3-slider-header">
                        <span className="m3-slider-label">CPU Threads</span>
                        <span className="settings-value-badge">{speechSettings.threads || 4}</span>
                      </div>
                      <input
                        type="range"
                        className="m3-slider"
                        aria-label="CPU Threads"
                        value={speechSettings.threads || 4}
                        onChange={(e) => updateSpeechSetting("threads", parseInt(e.target.value))}
                        min="1"
                        max={specs?.cpu_cores_logical || 16}
                        style={getSliderStyle(speechSettings.threads || 4, 1, specs?.cpu_cores_logical || 16)}
                      />
                      <span className="settings-option-desc">
                        Number of threads to allocate for transcription. (Recommended: 4)
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="settings-column">
                {/* Translation options */}
                <div className="settings-subsection">
                  <div className="settings-subsection-title">
                    <Sparkles size={16} />
                    Translation Settings
                  </div>
                  <div className="m3-field-group">
                    <PremiumToggle
                      checked={speechSettings.translate === true}
                      onChange={(val) => updateSpeechSetting("translate", val)}
                      label="Translate to English"
                      description="Auto-translate foreign languages to English during transcription"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  // ─── Appearance Settings ───
  const renderTtsSettings = () => {
    const TTS_VOICES = [
      { value: "ff_siwis", label: "Siwis - Female (default)" },
      { value: "af_heart", label: "Heart - Female, US English" },
      { value: "af_bella", label: "Bella - Female, US English" },
      { value: "af_nicole", label: "Nicole - Female, US English" },
      { value: "af_sarah", label: "Sarah - Female, US English" },
      { value: "am_michael", label: "Michael - Male, US English" },
      { value: "am_fenrir", label: "Fenrir - Male, US English" },
      { value: "bf_emma", label: "Emma - Female, UK English" },
      { value: "bm_george", label: "George - Male, UK English" },
      { value: "ef_dora", label: "Dora - Female, Español" },
      { value: "if_sara", label: "Sara - Female, Italiano" },
      { value: "pf_dora", label: "Dora - Female, Português" },
      { value: "jf_alpha", label: "Alpha - Female, 日本語" },
      { value: "zf_xiaobei", label: "Xiaobei - Female, 中文" },
    ];

    return (
      <>
        <SectionHeader
          icon={Volume2}
          title={translate("settings.tts")}
          count={2}
          color="#8b5cf6"
          isExpanded={expandedSections.tts}
          onToggle={() => toggleSection("tts")}
        />

        {expandedSections.tts && (
          <div className="settings-expanded-content">
            <div className="settings-two-column">
              <div className="settings-column">
                <div className="settings-subsection">
                  <div className="settings-subsection-title">
                    <Volume2 size={16} />
                    Voice Defaults
                  </div>
                  <div className="m3-field-group">
                    <div className="m3-text-field">
                      <label className="m3-text-field-label" htmlFor="settings-tts-voice">Default Voice</label>
                      <select
                        id="settings-tts-voice"
                        className="m3-input"
                        value={ttsSettings?.voice || "ff_siwis"}
                        onChange={(e) => updateTtsSetting("voice", e.target.value)}
                      >
                        {TTS_VOICES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <span className="settings-option-desc" style={{ marginTop: "4px", display: "block" }}>
                        Default Kokoro voice for generated WAV files.
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="settings-column">
                <div className="settings-subsection">
                  <div className="settings-subsection-title">
                    <Gauge size={16} />
                    Speech Timing
                  </div>
                  <div className="m3-slider-group">
                    <div className="m3-slider-header">
                      <span className="m3-slider-label">Speed</span>
                      <span className="settings-value-badge">{(ttsSettings?.speed || 1).toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      className="m3-slider"
                      aria-label="Speed"
                      value={ttsSettings?.speed || 1}
                      onChange={(e) => updateTtsSetting("speed", parseFloat(e.target.value))}
                      min="0.5"
                      max="2"
                      step="0.05"
                      style={getSliderStyle(ttsSettings?.speed || 1, 0.5, 2)}
                    />
                    <span className="settings-option-desc">
                      1.00x is natural speed. Lower values are slower, higher values are faster.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  // ─── Backup Settings ───
  const renderBackupSettings = () => {
    const scopes = backupInfo?.scopes || [];
    return (
      <>
        <SectionHeader
          icon={DatabaseBackup}
          title={translate("settings.backup")}
          count={3}
          color="#0ea5e9"
          isExpanded={expandedSections.backup}
          onToggle={() => toggleSection("backup")}
        />

        {expandedSections.backup && (
          <div className="settings-expanded-content">
            <div className="settings-two-column">
              <div className="settings-column">
                <div className="settings-subsection">
                  <div className="settings-subsection-title">
                    <DownloadCloud size={16} />
                    {tr("Create a backup")}
                  </div>
                  {backupInfo?.automatic && (
                    <div
                      style={{
                        padding: "12px",
                        marginBottom: "12px",
                        border: "1px solid var(--border-color)",
                        borderRadius: "10px",
                        background: "var(--md-sys-color-surface-container-low)",
                      }}
                    >
                      <div className="settings-option-desc" style={{ display: "flex", gap: "8px", alignItems: "flex-start", marginBottom: backupInfo.automatic.backups.length ? "10px" : 0 }}>
                        <DatabaseBackup size={15} style={{ marginTop: "2px", flexShrink: 0 }} />
                        <span>
                          {tr("Automatic daily backup")}: {backupInfo.automatic.backups.length} {tr("kept")}. {tr("One backup per day, the newest three kept.")}
                        </span>
                      </div>
                                                {backupInfo.automatic.backups.map((item) => (
                        <div
                          key={item.filename}
                          data-auto-backup={item.filename}
                          data-auto-backup-size={item.sizeBytes}
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            padding: "8px 0",
                            borderTop: "1px solid var(--border-color)",
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: "0.82rem" }}>{item.day}</div>
                            <span className="settings-option-desc">{formatBytes(item.sizeBytes)}</span>
                          </div>
                          <button
                            type="button"
                            className="m3-btn m3-btn-outlined"
                            disabled={Boolean(backupBusy)}
                            onClick={() => handleRestoreAutoBackup(item)}
                            aria-label={`${tr("Restore")} ${item.day}`}
                            style={{ minHeight: "32px", height: "auto", display: "inline-flex", alignItems: "center", gap: "6px" }}
                          >
                            <RotateCcw size={13} />
                            {backupBusy === `auto-${item.filename}` ? tr("Restoring…") : tr("Restore")}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {scopes.length === 0 ? (
                    <span className="settings-option-desc">{tr("Reading workspace data…")}</span>
                  ) : (
                    scopes.map((scope) => (
                      <div
                        key={scope.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "16px",
                          padding: "14px",
                          marginBottom: "10px",
                          border: "1px solid var(--border-color)",
                          borderRadius: "12px",
                          background: "var(--md-sys-color-surface-container-low)",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: "8px" }}>
                            <Archive size={14} />
                            {scope.label}
                          </div>
                          <span className="settings-option-desc" style={{ display: "block", marginTop: "2px" }}>
                            {scope.description}
                          </span>
                          <span className="settings-value-badge" style={{ marginTop: "6px", display: "inline-block" }}>
                            {scope.fileCount} file(s) · {formatBytes(scope.sizeBytes)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="m3-btn m3-btn-outlined"
                          disabled={Boolean(backupBusy)}
                          onClick={() => handleExportBackup(scope.id)}
                        >
                          {backupBusy === `export-${scope.id}` ? tr("Preparing…") : tr("Download")}
                        </button>
                      </div>
                    ))
                  )}
                  <span className="settings-option-desc" style={{ display: "flex", gap: "6px", alignItems: "flex-start" }}>
                    <ShieldCheck size={14} style={{ marginTop: "2px", flexShrink: 0 }} />
                    {tr("Backups never include model weights or backend binaries, so they stay small and portable.")}
                  </span>
                </div>
              </div>

              <div className="settings-column">
                <div className="settings-subsection">
                  <div className="settings-subsection-title">
                    <Upload size={16} />
                    {tr("Restore a backup")}
                  </div>

                  <label
                    className="m3-btn m3-btn-outlined"
                    style={{ display: "inline-flex", alignItems: "center", gap: "8px", cursor: "pointer", marginBottom: "12px" }}
                  >
                    <FileArchive size={16} />
                    {backupBusy === "inspect" ? tr("Reading backup…") : tr("Choose a .tar.gz backup…")}
                    <input
                      type="file"
                      accept=".gz,.tgz,application/gzip,application/x-gzip"
                      style={{ display: "none" }}
                      disabled={Boolean(backupBusy)}
                      onChange={(event) => {
                        const file = event.target.files?.[0] || null;
                        event.target.value = "";
                        handleSelectRestoreFile(file);
                      }}
                    />
                  </label>

                  {restoreFile && (
                    <div style={{ fontSize: "0.8rem", marginBottom: "10px", opacity: 0.8 }}>{restoreFile.name}</div>
                  )}

                  {restorePreview && (
                    <div
                      style={{
                        padding: "14px",
                        border: "1px solid var(--border-color)",
                        borderRadius: "12px",
                        background: "var(--md-sys-color-surface-container-low)",
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: "6px" }}>{tr("Backup contents")}</div>
                      <div className="settings-option-desc">{tr("Created")} {new Date(restorePreview.manifest?.createdAt || Date.now()).toLocaleString()}</div>
                      <div className="settings-option-desc">{tr("Scope:")} {tr(restorePreview.manifest?.scope || "unknown")}</div>
                      <div className="settings-value-badge" style={{ margin: "8px 0", display: "inline-block" }}>
                        {restorePreview.restoredCount} {tr("file(s).")} · {formatBytes(restorePreview.totalBytes)}
                      </div>
                      <div className="settings-option-desc">{tr("Areas:")} {(restorePreview.areas || []).join(", ") || tr("none")}</div>
                      {Array.isArray(restorePreview.models) && restorePreview.models.length > 0 && (
                        <div className="settings-option-desc">
                          {tr("Model list:")} {restorePreview.models.map((model) => model.name).join(", ")}
                        </div>
                      )}
                      <button
                        type="button"
                        className="m3-btn m3-btn-filled"
                        style={{ marginTop: "12px" }}
                        disabled={Boolean(backupBusy)}
                        onClick={handleRestoreBackup}
                      >
                        {backupBusy === "restore" ? tr("Restoring…") : tr("Restore now")}
                      </button>
                    </div>
                  )}

                  {restoreResult && (
                    <div className="settings-option-desc" style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      <Check size={14} /> {tr("Restored")} {restoreResult.restoredCount} {tr("file(s).")}
                    </div>
                  )}

                  <span className="settings-option-desc" style={{ display: "block", marginTop: "10px" }}>
                    {tr("Restoring overwrites matching files in your workspace. Existing models and generated media that are not part of the backup are kept.")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  // ─── Phone & Network Access ───
  const renderNetworkSettings = () => (
    <>
      <SectionHeader
        icon={Wifi}
        title={tr("Phone & Network Access")}
        count={2}
        color="#14b8a6"
        isExpanded={expandedSections.network}
        onToggle={() => toggleSection("network")}
      />

      {expandedSections.network && (
        <div className="settings-expanded-content">
          <div className="settings-two-column">
            <div className="settings-column">
              <div className="settings-subsection" style={{ marginBottom: "22px" }}>
                <div className="settings-subsection-title">
                  <ShieldCheck size={16} />
                  {tr("Local-only mode")}
                </div>
                <p className="settings-option-desc" style={{ marginTop: "10px" }}>
                  {tr("Serve the interface on 127.0.0.1 only and require a random token. The token and its link are printed in the server console. Use this to keep other devices away from the studio.")}
                </p>
                <div className="network-status-row">
                  <span className={`network-dot ${networkInfo?.localOnly ? "on" : ""}`} aria-hidden="true" />
                  <strong>{networkInfo ? (networkInfo.localOnly ? tr("On") : tr("Off")) : tr("Reading…")}</strong>
                </div>
                {networkInfo?.remote ? (
                  <p className="settings-option-desc" style={{ marginTop: "12px" }}>
                    {tr("Change local-only mode on the computer that runs the studio.")}
                  </p>
                ) : (
                  <button
                    type="button"
                    className={networkInfo?.localOnly ? "m3-btn m3-btn-outlined" : "m3-btn m3-btn-filled"}
                    disabled={!networkInfo || networkBusy || networkInfo.enabled}
                    onClick={handleToggleLocalOnly}
                    style={{ marginTop: "12px" }}
                  >
                    {networkBusy ? tr("Working…") : networkInfo?.localOnly ? tr("Turn off local-only mode") : tr("Turn on local-only mode")}
                  </button>
                )}
                {networkInfo?.localOnly && (
                  <p className="settings-option-desc" style={{ marginTop: "10px", overflowWrap: "anywhere" }}>
                    {tr("The access link and token are printed in the server console.")} {networkInfo?.localUrl}
                  </p>
                )}
              </div>

              <div className="settings-subsection">
                <div className="settings-subsection-title">
                  <Wifi size={16} />
                  {tr("Local network")}
                </div>
                <p className="settings-option-desc" style={{ marginTop: "10px" }}>
                  {tr("Off by default: the studio answers only on this computer. Turn it on to open the studio from a phone or tablet on the same Wi-Fi.")}
                </p>
                <div className="network-status-row">
                  <span className={`network-dot ${networkInfo?.enabled ? "on" : ""}`} aria-hidden="true" />
                  <strong>{networkInfo ? (networkInfo.enabled ? tr("On") : tr("Off")) : tr("Reading…")}</strong>
                  {networkInfo?.enabled && networkInfo?.url && (
                    <span className="settings-value-badge">{networkInfo.url}</span>
                  )}
                </div>
                {networkInfo?.remote ? (
                  <p className="settings-option-desc" style={{ marginTop: "14px" }}>
                    {tr("This device is connected from the network. Change phone access and read the code on the computer that runs the studio.")}
                  </p>
                ) : (
                  <button
                    type="button"
                    className={networkInfo?.enabled ? "m3-btn m3-btn-outlined" : "m3-btn m3-btn-filled"}
                    disabled={!networkInfo || networkBusy || networkInfo.localOnly}
                    onClick={handleToggleNetwork}
                    style={{ marginTop: "14px" }}
                  >
                    {networkBusy ? tr("Working…") : networkInfo?.enabled ? tr("Turn off phone access") : tr("Turn on phone access")}
                  </button>
                )}
                {networkError && <div className="network-error" role="alert">{networkError}</div>}
                {!networkInfo?.remote && networkInfo?.enabled && (
                  <>
                    <div className="network-code-box">
                      <span>{tr("Access code")}</span>
                      <strong aria-label={tr("Access code")}>{networkInfo.code || tr("Open this page on the host to see the code")}</strong>
                    </div>
                    <p className="settings-option-desc" style={{ marginTop: "10px" }}>
                      {tr("On your phone, open")} <code>{networkInfo.url || networkInfo.localUrl}</code>{tr(", then enter this code. A session lasts 30 days.")}
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined"
                        disabled={networkBusy}
                        onClick={handleRotateNetworkCode}
                        style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                      >
                        <RefreshCw size={14} />
                        {tr("New code")}
                      </button>
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined"
                        disabled={networkBusy}
                        onClick={handleForgetNetworkDevices}
                        style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                      >
                        <Users size={14} />
                        {tr("Forget all devices")}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="settings-column">
              <div className="settings-subsection">
                <div className="settings-subsection-title">
                  <ShieldCheck size={16} />
                  {tr("Safe by default")}
                </div>
                <ul className="network-rules">
                  <li>{tr("The server starts on 127.0.0.1. No other device can connect until you turn access on.")}</li>
                  <li>{tr("Every phone session needs the 6-digit code and an HttpOnly cookie. A new code signs out all devices.")}</li>
                  <li>{tr("Remote devices cannot open a terminal, run agents or plugins, export a backup, install an update, or read the API keys.")}</li>
                  <li>{tr("Requests from other websites are rejected, and the browser gets a strict Content Security Policy.")}</li>
                  <li>{tr("Config files are written with owner-only permissions where the disk supports it.")}</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ─── Updates & Version ───
  const renderUpdatesSettings = () => (
    <>
      <SectionHeader
        icon={RefreshCw}
        title={translate("settings.updates")}
        count={3}
        color="#f59e0b"
        isExpanded={expandedSections.update}
        onToggle={() => toggleSection("update")}
      />

      {expandedSections.update && (
        <div className="settings-expanded-content">
          <div className="settings-two-column">
            <div className="settings-column">
              <div className="settings-subsection">
                <div className="settings-subsection-title">
                  <Info size={16} />
                  {tr("Installed build")}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", margin: "10px 0" }}>
                  <span className="settings-value-badge">{tr("Version")} {updateInfo?.version || "…"}</span>
                  <span className="settings-value-badge">
                    {updateInfo?.packaged ? tr("single executable") : tr("portable bundle")}
                  </span>
                  {updateInfo?.platform && (
                    <span className="settings-value-badge">
                      {updateInfo.platform}-{updateInfo.arch}
                    </span>
                  )}
                  <span className="settings-value-badge">{tr("server")} {updateInfo?.build || "…"}</span>
                </div>
                <span className="settings-option-desc" style={{ display: "block", wordBreak: "break-all" }}>
                  {tr("Data folder:")} {updateInfo?.root || "…"}
                </span>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "14px" }}>
                  <button
                    type="button"
                    className="m3-btn m3-btn-filled"
                    disabled={Boolean(updateBusy)}
                    onClick={handleCheckForUpdates}
                  >
                    <RefreshCw size={15} />
                    {updateBusy === "check" ? tr("Checking…") : tr("Check for updates")}
                  </button>
                  <a
                    className="m3-btn m3-btn-outlined"
                    href={updateCheck?.releaseUrl || "https://github.com/cameleonnbss/Portable-USB-AI-Studio/releases"}
                    target="_blank"
                    rel="noreferrer"
                    style={{ textDecoration: "none" }}
                  >
                    {tr("Release notes")}
                  </a>
                </div>

                <span className="settings-option-desc" style={{ display: "block", marginTop: "10px" }}>
                  {tr("The same commands are available from a terminal:")} <code>studio update check</code> {tr("and")} <code>studio update apply</code>.
                </span>

                {updateError && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "12px 14px",
                      borderRadius: "12px",
                      border: "1px solid var(--md-sys-color-error, #ef4444)",
                      color: "var(--md-sys-color-error, #ef4444)",
                      fontSize: "0.85rem",
                    }}
                  >
                    {tr(updateError)}
                  </div>
                )}
              </div>
            </div>

            <div className="settings-column">
              <div className="settings-subsection">
                <div className="settings-subsection-title">
                  <DownloadCloud size={16} />
                  {tr("Latest release")}
                </div>

                {!updateCheck && !updatePending && (
                  <span className="settings-option-desc" style={{ display: "block" }}>
                    {tr("Run a check to compare this build with the newest GitHub release. Updates are downloaded next to your models and installed on the next start, so chats, weights and settings are kept.")}
                  </span>
                )}

                {updateCheck && (
                  <div
                    style={{
                      padding: "14px",
                      border: "1px solid var(--border-color)",
                      borderRadius: "12px",
                      background: "var(--md-sys-color-surface-container-low)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                      {updateCheck.updateAvailable ? <Sparkles size={16} /> : <Check size={16} />}
                      {updateCheck.updateAvailable
                        ? `${tr("Version")} ${updateCheck.latest} ${tr("is available")}`
                        : `${tr("You are on the latest version")} (${updateCheck.current})`}
                    </div>
                    {updateCheck.publishedAt && (
                      <span className="settings-option-desc" style={{ display: "block", marginTop: "4px" }}>
                        {tr("Published")} {new Date(updateCheck.publishedAt).toLocaleDateString()}
                      </span>
                    )}
                    {updateCheck.notes && (
                      <pre
                        style={{
                          marginTop: "10px",
                          maxHeight: "160px",
                          overflow: "auto",
                          whiteSpace: "pre-wrap",
                          fontSize: "0.75rem",
                          opacity: 0.85,
                          fontFamily: "inherit",
                        }}
                      >
                        {updateCheck.notes}
                      </pre>
                    )}
                    {updateCheck.updateAvailable && (
                      <button
                        type="button"
                        className="m3-btn m3-btn-filled"
                        style={{ marginTop: "12px" }}
                        disabled={Boolean(updateBusy)}
                        onClick={handleInstallUpdate}
                      >
                        <DownloadCloud size={15} />
                        {updateBusy === "install" ? tr("Downloading…") : tr("Download & install")}
                      </button>
                    )}
                    {updateCheck.asset?.kind === "unsupported" && (
                      <span className="settings-option-desc" style={{ display: "block", marginTop: "8px" }}>
                        {updateCheck.asset.reason}
                      </span>
                    )}
                  </div>
                )}

                {updatePending && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "14px",
                      borderRadius: "12px",
                      border: "1px solid var(--border-color)",
                      background: "rgba(16, 185, 129, 0.12)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                      <Check size={16} /> {tr("Update")} {updatePending.version} {tr("is ready")}
                    </div>
                    <span className="settings-option-desc" style={{ display: "block", marginTop: "4px" }}>
                      {tr("Install it now: the studio restarts by itself on the new version. Models, outputs, chats and settings stay in place.")}
                    </span>
                    <button
                      type="button"
                      className="m3-btn"
                      disabled={updateBusy === "install"}
                      style={{ marginTop: "10px" }}
                      onClick={async () => {
                        setUpdateBusy("install");
                        try {
                          await installStagedUpdate();
                          setUpdateBusy("restarting");
                          setTimeout(() => { window.location.reload(); }, 6000);
                        } catch (err) {
                          setUpdateBusy("");
                        }
                      }}
                    >
                      {updateBusy === "install" ? tr("Installing and restarting…") : tr("Install and restart now")}
                    </button>
                    {updatePending.directory && (
                      <span className="settings-option-desc" style={{ display: "block", marginTop: "6px", wordBreak: "break-all" }}>
                        {tr("Staged in")} {updatePending.directory}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );

  const renderProfilesSettings = () => {
    const activeId = profileInfo?.profile?.id ?? null;
    const rows = [];
    if (profileInfo?.shared) rows.push({ ...profileInfo.shared, id: null, isDefault: true });
    for (const item of profileInfo?.profiles || []) rows.push({ ...item, isDefault: false });
    return (
      <>
        <SectionHeader
          icon={Users}
          title={tr("Profiles & users")}
          count={rows.length}
          color="#8b5cf6"
          isExpanded={expandedSections.profiles}
          onToggle={() => toggleSection("profiles")}
        />
        {expandedSections.profiles && (
          <div className="settings-expanded-content">
            <div className="settings-subsection">
              <div className="settings-subsection-title">
                <UserPlus size={16} />
                {tr("Create a profile")}
              </div>
              <span className="settings-option-desc" style={{ display: "block", marginTop: "6px" }}>
                {tr("Each profile keeps its own conversations and settings. Each browser remembers its own profile, so two people on one server never see each other's chats. The loaded text model is shared and runs one answer at a time.")}
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "10px", marginTop: "14px" }}>
                <div className="m3-text-field" style={{ minWidth: "220px" }}>
                  <label className="m3-text-field-label" htmlFor="new-profile-name">{tr("New profile name")}</label>
                  <input
                    id="new-profile-name"
                    className="m3-input"
                    type="text"
                    value={newProfileName}
                    maxLength={32}
                    placeholder="alice"
                    autoComplete="off"
                    onChange={(event) => setNewProfileName(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") handleCreateProfile(); }}
                  />
                </div>
                <button
                  type="button"
                  className="m3-btn m3-btn-filled"
                  disabled={Boolean(profileBusy) || !newProfileName.trim()}
                  onClick={handleCreateProfile}
                  style={{ display: "inline-flex", alignItems: "center", gap: "8px", height: "40px" }}
                >
                  <UserPlus size={15} />
                  {profileBusy === "create" ? tr("Creating…") : tr("Create")}
                </button>
              </div>
              {profileError && (
                <div className="settings-option-desc" role="alert" style={{ color: "var(--md-sys-color-error)", marginTop: "10px" }}>
                  {profileError}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "10px", marginTop: "16px" }}>
                {rows.map((item) => {
                  const isActive = (item.id ?? null) === activeId;
                  const key = item.id || "default";
                  return (
                    <div
                      key={key}
                      data-profile-id={key}
                      style={{
                        padding: "14px",
                        borderRadius: "12px",
                        border: isActive ? "2px solid var(--md-sys-color-primary)" : "1px solid var(--border-color)",
                        background: "var(--md-sys-color-surface-container-low)",
                        minWidth: 0,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                        <Users size={15} />
                        <strong style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.isDefault ? tr("default (shared folders)") : item.id}</strong>
                        {isActive && (
                          <span className="settings-value-badge" style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            <UserCheck size={12} /> {tr("Active")}
                          </span>
                        )}
                      </div>
                      <div className="settings-option-desc" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        <span>{item.conversations} {tr("conversations")}</span>
                        <span>·</span>
                        <span>{item.textModels} {tr("text models")}</span>
                        <span>·</span>
                        <span>{item.imageModels} {tr("image models")}</span>
                      </div>

                      {renamingId === item.id ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" }}>
                          <input
                            className="m3-input"
                            type="text"
                            aria-label={tr("New name")}
                            value={renameDraft}
                            maxLength={32}
                            autoFocus
                            onChange={(event) => setRenameDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") handleRenameProfile(item.id);
                              if (event.key === "Escape") { setRenamingId(""); setRenameDraft(""); }
                            }}
                            style={{ flex: "1 1 120px", minWidth: 0 }}
                          />
                          <button
                            type="button"
                            className="m3-btn m3-btn-filled"
                            disabled={Boolean(profileBusy) || !renameDraft.trim()}
                            onClick={() => handleRenameProfile(item.id)}
                            style={{ height: "34px" }}
                          >
                            {profileBusy === `rename-${item.id}` ? tr("Saving…") : tr("Save")}
                          </button>
                          <button
                            type="button"
                            className="m3-btn m3-btn-outlined"
                            onClick={() => { setRenamingId(""); setRenameDraft(""); }}
                            style={{ height: "34px" }}
                          >
                            {tr("Cancel")}
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" }}>
                          {!isActive && (
                            <button
                              type="button"
                              className="m3-btn m3-btn-filled"
                              disabled={Boolean(profileBusy)}
                              onClick={() => handleSwitchProfile(item.id)}
                              style={{ height: "34px", display: "inline-flex", alignItems: "center", gap: "6px" }}
                            >
                              <UserCheck size={13} />
                              {profileBusy === `switch-${key}` ? tr("Switching…") : tr("Use this profile")}
                            </button>
                          )}
                          {!item.isDefault && (
                            <button
                              type="button"
                              className="m3-btn m3-btn-outlined"
                              disabled={Boolean(profileBusy)}
                              onClick={() => { setRenamingId(item.id); setRenameDraft(item.id); setProfileError(""); }}
                              style={{ height: "34px", display: "inline-flex", alignItems: "center", gap: "6px" }}
                            >
                              <Pencil size={13} /> {tr("Rename")}
                            </button>
                          )}
                          {!item.isDefault && !isActive && (
                            <button
                              type="button"
                              className="m3-btn m3-btn-outlined"
                              disabled={Boolean(profileBusy)}
                              onClick={() => handleDeleteProfile(item)}
                              style={{ height: "34px", display: "inline-flex", alignItems: "center", gap: "6px", color: "var(--md-sys-color-error)" }}
                            >
                              <Trash2 size={13} /> {tr("Delete")}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  const renderAppearanceSettings = () => (
    <>
      <SectionHeader 
        icon={Palette} 
        title={translate("settings.appearance")} 
        count={4}
        color="var(--md-sys-color-primary)"
        isExpanded={expandedSections.appearance}
        onToggle={() => toggleSection("appearance")}
      />
      
      {expandedSections.appearance && (
        <div className="settings-expanded-content">
          <div className="settings-subsection">
            {/* Interface language Sub-section */}
            <div className="settings-subsection-title">
              <Globe size={16} />
              {translate("settings.language")}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "14px" }}>
              {LANGUAGES.map((entry) => {
                const isActive = language === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={isActive ? "m3-btn m3-btn-filled" : "m3-btn m3-btn-outlined"}
                    onClick={() => applyLanguage(entry.id)}
                    aria-pressed={isActive}
                    style={{ fontSize: "0.78rem", height: "34px", display: "flex", alignItems: "center", gap: "6px" }}
                  >
                    {isActive && <Check size={13} strokeWidth={3} />}
                    {entry.label}
                  </button>
                );
              })}
            </div>
            <span className="settings-option-desc" style={{ display: "block", marginTop: "10px" }}>
              {translate("settings.languageHint")}
            </span>

            <div style={{ height: "1px", background: "var(--border-color)", margin: "24px 0" }} />

            {/* Color Themes Sub-section */}
            <div className="settings-subsection-title">
              <Palette size={16} />
              {translate("settings.colorThemes")}
            </div>
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 200px), 1fr))",
              gap: "14px",
              marginTop: "14px"
            }}>
              {THEMES.map((t) => {
                const isActive = theme === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTheme(t.id)}
                    className={`theme-card-btn ${isActive ? "active" : ""}`}
                    style={{
                      background: t.bg,
                      color: t.type === "dark" ? "#f4f4f5" : "#0f172a",
                      border: isActive ? "2px solid var(--md-sys-color-primary)" : "1px solid var(--border-color)",
                      borderRadius: "14px",
                      padding: "18px",
                      textAlign: "left",
                      cursor: "pointer",
                      position: "relative",
                      display: "flex",
                      flexDirection: "column",
                      gap: "14px",
                      boxShadow: isActive ? "0 4px 16px color-mix(in srgb, var(--md-sys-color-primary) 25%, transparent)" : "none",
                      transition: "all 0.25s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", width: "100%", minWidth: 0 }}>
                      <span style={{ fontWeight: 700, fontSize: "0.88rem", letterSpacing: "-0.01em", minWidth: 0, overflowWrap: "anywhere" }}>{t.name}</span>
                      {isActive && (
                        <div style={{
                          background: "linear-gradient(135deg, var(--md-sys-color-primary), var(--md-sys-color-secondary))",
                          color: "var(--md-sys-color-on-primary)",
                          borderRadius: "50%",
                          width: "22px",
                          height: "22px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: "0 2px 6px color-mix(in srgb, var(--md-sys-color-primary) 40%, transparent)"
                        }}>
                          <Check size={13} strokeWidth={3} />
                        </div>
                      )}
                    </div>
                    
                    {/* Preview circles for primary and secondary colors */}
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <div style={{ width: "26px", height: "26px", borderRadius: "50%", background: t.primary, border: "2px solid rgba(255,255,255,0.25)", boxShadow: "0 2px 6px rgba(0,0,0,0.15)" }} title="Primary" />
                      <div style={{ width: "26px", height: "26px", borderRadius: "50%", background: t.secondary, border: "2px solid rgba(255,255,255,0.25)", boxShadow: "0 2px 6px rgba(0,0,0,0.15)" }} title="Secondary" />
                      <div style={{ width: "26px", height: "26px", borderRadius: "50%", background: t.bg, border: "1.5px solid rgba(0,0,0,0.12)", boxShadow: "inset 0 2px 4px rgba(0,0,0,0.06)" }} title="Background" />
                      <span style={{ marginLeft: "auto", fontSize: "0.7rem", color: "var(--md-sys-color-on-surface-variant)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        {t.type}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Divider separating sub-sections inside the single card */}
            <div style={{
              height: "1px",
              background: "var(--border-color)",
              margin: "24px 0"
            }} />

            {/* Text & Interface Size Sub-section */}
            <div className="settings-subsection-title">
              <Type size={16} />
              {translate("settings.textSize")}
            </div>
            <div className="m3-slider-group" style={{ maxWidth: "480px", marginTop: "14px" }}>
              <div className="m3-slider-header">
                <span className="m3-slider-label">{translate("settings.fontSize")}</span>
                <span className="settings-value-badge">{fontSize || 16}px</span>
              </div>
              <input
                type="range"
                className="m3-slider"
                aria-label={translate("settings.fontSize")}
                value={fontSize || 16}
                onChange={(e) => setFontSize(parseInt(e.target.value))}
                min="12"
                max="24"
                step="1"
                style={getSliderStyle(fontSize || 16, 12, 24)}
              />
              <span className="settings-option-desc">
                {translate("settings.fontSizeHint")}
              </span>
            </div>

            <div style={{ height: "1px", background: "var(--border-color)", margin: "24px 0" }} />

            {/* Motion Sub-section */}
            <div className="settings-subsection-title">
              <Sparkles size={16} />
              {tr("Motion")}
            </div>
            <label className="settings-reduce-motion">
              <input
                type="checkbox"
                checked={reduceMotion === true}
                onChange={(event) => setReduceMotion?.(event.target.checked)}
              />
              <span>
                <span className="settings-option-label">{tr("Reduce animations")}</span>
                <span className="settings-option-desc">{tr("Turns off transitions, spinners and smooth scrolling across the studio.")}</span>
              </span>
            </label>
          </div>
        </div>
      )}
    </>
  );

  const renderStorageSettings = () => {
    const disk = storageInfo?.disk || null;
    const level = disk?.level || "unknown";
    const health = storageInfo?.chatHealth || null;
    const levelColor = level === "critical"
      ? "var(--md-sys-color-error)"
      : level === "low" ? "#f59e0b" : "var(--md-sys-color-primary)";
    const usedPercent = disk?.usedBytes !== null && disk?.totalBytes
      ? Math.max(0, Math.min(100, Math.round((disk.usedBytes / disk.totalBytes) * 100)))
      : 0;
    const folders = storageInfo?.folders ? Object.entries(storageInfo.folders) : [];
    const warning = level === "critical" ? (
      <>{tr("The key is almost full: only")} <b>{formatBytes(disk.freeBytes)}</b> {tr("left. Free space now, or the next save can fail.")}</>
    ) : level === "low" ? (
      <>{tr("Only")} <b>{formatBytes(disk.freeBytes)}</b> {tr("left on this key. A new model may not fit.")}</>
    ) : level === "unknown" ? (
      <>{tr("Check that the USB key is connected. The studio cannot read its free space right now.")}</>
    ) : "";

    return (
      <>
        <SectionHeader
          icon={HardDrive}
          title={tr("Storage on this key")}
          count={3}
          color="#0ea5e9"
          isExpanded={expandedSections.storage}
          onToggle={() => toggleSection("storage")}
        />
        {expandedSections.storage && (
          <div className="settings-expanded-content">
            <div className="settings-subsection">
              <div className="settings-subsection-title">
                <HardDrive size={16} />
                {tr("Free space")}
                {level === "critical" && (
                  <span className="settings-value-badge" style={{ marginLeft: "8px", background: "var(--md-sys-color-error)", color: "#fff" }}>{tr("Almost full")}</span>
                )}
                {level === "low" && (
                  <span className="settings-value-badge" style={{ marginLeft: "8px", background: "#f59e0b", color: "#111" }}>{tr("Low")}</span>
                )}
              </div>

              {storageError && (
                <div role="alert" className="settings-option-desc" style={{ color: "var(--md-sys-color-error)", marginTop: "10px" }}>
                  {storageError}
                </div>
              )}
              {!storageInfo && !storageError && (
                <span className="settings-option-desc" style={{ display: "block", marginTop: "10px" }}>{tr("Reading…")}</span>
              )}

              {disk && (
                <div className="storage-panel" data-storage-level={level}>
                  <div className="storage-panel-head">
                    <div>
                      <div className="storage-free-value">{disk.freeBytes === null ? "—" : formatBytes(disk.freeBytes)}</div>
                      <div className="settings-option-desc">
                        {tr("free of")} {disk.totalBytes ? formatBytes(disk.totalBytes) : "—"}
                        {disk.freePercent !== null && disk.freePercent !== undefined ? ` · ${disk.freePercent}%` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="m3-btn m3-btn-outlined"
                      style={{ height: "32px", display: "inline-flex", alignItems: "center", gap: "6px" }}
                      onClick={loadStorage}
                      disabled={storageBusy}
                    >
                      <RefreshCw size={14} /> {storageBusy ? tr("Reading…") : tr("Refresh")}
                    </button>
                  </div>
                  <div
                    className="storage-meter"
                    role="img"
                    aria-label={`${tr("Used space")}: ${usedPercent}%`}
                  >
                    <div className="storage-meter-fill" style={{ width: `${usedPercent}%`, background: levelColor }} />
                  </div>
                  {warning && (
                    <div className="storage-warning" role="alert" style={{ borderColor: levelColor, color: level === "ok" ? undefined : levelColor }}>
                      <ShieldCheck size={16} />
                      <span>{warning}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {folders.length > 0 && (
              <div className="settings-subsection">
                <div className="settings-subsection-title">{tr("What this key holds")}</div>
                <div className="storage-folder-list">
                  {folders.map(([key, item]) => (
                    <div className="storage-folder-row" key={key}>
                      <span className="storage-folder-label" title={item.label}>{item.label}</span>
                      <span className="storage-folder-files">{item.files} {tr("file(s)")}</span>
                      <span className="storage-folder-size">{item.size}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="settings-subsection">
              <div className="settings-subsection-title">
                <ShieldCheck size={16} />
                {tr("Saved conversations")}
              </div>
              {health && (health.repaired?.length > 0 || health.broken?.length > 0) ? (
                <div className="storage-health" role="status">
                  {health.repaired?.length > 0 && (
                    <div>
                      <b>{health.repaired.length}</b> {tr("damaged file(s) restored from a readable copy:")}{" "}
                      {health.repaired.map((item) => item.file).join(", ")}
                    </div>
                  )}
                  {health.broken?.length > 0 && (
                    <div style={{ color: "var(--md-sys-color-error)" }}>
                      <b>{health.broken.length}</b> {tr("unreadable file(s) kept in the corrupt folder:")}{" "}
                      {health.broken.map((item) => item.file).join(", ")}
                    </div>
                  )}
                  <div className="settings-option-desc">
                    {tr("The damaged bytes are kept, so nothing is thrown away without a copy.")}
                  </div>
                </div>
              ) : (
                <span className="settings-option-desc" style={{ display: "block", marginTop: "10px" }}>
                  {tr("All saved conversations are readable.")}
                </span>
              )}
              <span className="settings-option-desc" style={{ display: "block", marginTop: "10px" }}>
                {tr("Each conversation is written to a temporary file, flushed, then renamed. A pulled key leaves the previous version whole.")}
              </span>
            </div>

            <div className="settings-subsection">
              <span className="settings-option-desc">
                {tr("A model download that does not fit is refused before the first byte. The message gives the size needed and the space left.")}
              </span>
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="workspace-area settings-workspace">
      {/* Page Header */}
      <div className="workspace-title-section">
        <h2 className="workspace-title">{translate("settings.title")}</h2>
        <p className="workspace-subtitle">
          {translate("settings.subtitle")}
        </p>
        {profileInfo?.profile && (
          <div className="settings-option-desc" style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "10px" }}>
            <span className="settings-value-badge">{tr("Profile")}: {profileInfo.profile.id || tr("default (shared folders)")}</span>
            <span>{tr("This profile has its own conversations, models and settings.")}</span>
          </div>
        )}
        <div
          className="settings-language-quick"
          style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", marginTop: "14px" }}
        >
          <Globe size={15} />
          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{translate("settings.language")}</span>
          {LANGUAGES.filter((entry) => entry.id === "en" || entry.id === "fr").map((entry) => {
            const isActive = language === entry.id;
            return (
              <button
                key={`quick-${entry.id}`}
                type="button"
                className={isActive ? "m3-btn m3-btn-filled" : "m3-btn m3-btn-outlined"}
                onClick={() => applyLanguage(entry.id)}
                aria-pressed={isActive}
                style={{ fontSize: "0.78rem", height: "32px", display: "flex", alignItems: "center", gap: "6px" }}
              >
                {isActive && <Check size={13} strokeWidth={3} />}
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>


      {/* Central settings: the same four choices in one place, saved in one file. */}
      <CollapsibleCard
        id="central-settings"
        icon={HardDrive}
        title={tr("Central settings")}
        subtitle={tr("Models folder, export folder, work folder, language and theme — saved in app/config/ui-settings.json")}
        defaultExpanded
      >
        <div className="settings-subsection" style={{ display: "grid", gap: "18px", minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <label className="settings-subsection-title" htmlFor="central-models-folder" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <HardDrive size={16} /> {tr("Models folder")}
            </label>
            <input
              id="central-models-folder"
              className="chat-settings-input"
              style={{ width: "100%", minWidth: 0, marginTop: "8px", boxSizing: "border-box" }}
              value={centralDraft.modelsFolder}
              onChange={(event) => setCentralDraft((previous) => ({ ...previous, modelsFolder: event.target.value }))}
              placeholder={centralFolders?.defaults?.modelsFolder || "app/llm-models"}
              spellCheck={false}
            />
            <span className="settings-option-desc" style={{ display: "block", marginTop: "6px", overflowWrap: "anywhere", wordBreak: "break-all" }}>
              {centralFolders?.modelsFolderResolved || tr("A relative path follows the studio folder; an absolute path can use another disk.")}
            </span>
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="settings-subsection-title" htmlFor="central-exports-folder" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Archive size={16} /> {tr("Export folder")}
            </label>
            <input
              id="central-exports-folder"
              className="chat-settings-input"
              style={{ width: "100%", minWidth: 0, marginTop: "8px", boxSizing: "border-box" }}
              value={centralDraft.exportFolder}
              onChange={(event) => setCentralDraft((previous) => ({ ...previous, exportFolder: event.target.value }))}
              placeholder={centralFolders?.defaults?.exportFolder || "app/exports"}
              spellCheck={false}
            />
            <span className="settings-option-desc" style={{ display: "block", marginTop: "6px", overflowWrap: "anywhere", wordBreak: "break-all" }}>
              {centralFolders?.exportFolderResolved || tr("Every Markdown, JSON and ZIP export is written here.")}
            </span>
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="settings-subsection-title" htmlFor="central-work-folder" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <FolderOpen size={16} /> {tr("Work folder")}
            </label>
            <input
              id="central-work-folder"
              className="chat-settings-input"
              style={{ width: "100%", minWidth: 0, marginTop: "8px", boxSizing: "border-box" }}
              value={workFolder || ""}
              onChange={(event) => setWorkFolder?.(event.target.value)}
              placeholder={tr("Studio folder (default)")}
              spellCheck={false}
            />
            <span className="settings-option-desc" style={{ display: "block", marginTop: "6px", overflowWrap: "anywhere" }}>
              {tr("Folder the Code Agent reads and edits. Blank uses the studio folder.")}
            </span>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center" }}>
            <span className="settings-option-desc"><b>{tr("Preferred model")}:</b> {preferredModel || tr("None (first model)")}</span>
            <span className="settings-option-desc"><b>{tr("Context size")}:</b> {Number(textSettings?.contextSize) > 0 ? textSettings.contextSize : tr("Automatic")}</span>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "14px" }}>
            <label style={{ display: "grid", gap: "6px", minWidth: "180px" }}>
              <span className="settings-option-label"><Globe size={14} /> {translate("settings.language")}</span>
              <select className="chat-settings-select" value={language} onChange={(event) => applyLanguage(event.target.value)}>
                {LANGUAGES.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
              </select>
            </label>
            <label style={{ display: "grid", gap: "6px", minWidth: "180px" }}>
              <span className="settings-option-label"><Palette size={14} /> {translate("settings.colorThemes")}</span>
              <select className="chat-settings-select" value={theme} onChange={(event) => setTheme(event.target.value)}>
                {THEMES.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <button type="button" className="m3-btn m3-btn-filled" onClick={handleSaveCentralSettings} disabled={centralBusy}>
              {centralBusy ? <RefreshCw size={14} className="progress-spinner" /> : <Check size={14} />} {tr("Save settings")}
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={() => setCentralDraft({
                modelsFolder: centralFolders?.defaults?.modelsFolder || "app/llm-models",
                exportFolder: centralFolders?.defaults?.exportFolder || "app/exports",
              })}
              disabled={centralBusy}
            >
              <RotateCcw size={14} /> {tr("Use defaults")}
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={handleResetSavedSettings}
              disabled={centralBusy}
              title={tr("Theme, preferred model, context size and work folder go back to their defaults.")}
            >
              <RotateCcw size={14} /> {tr("Reset all settings")}
            </button>
            <span className="settings-option-desc">{tr("A relative path moves with the USB folder.")}</span>
          </div>
        </div>

        <div className="settings-subsection" style={{ marginTop: "24px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
            <div className="settings-subsection-title"><Gauge size={16} /> {tr("Measurement history")}</div>
            <button type="button" className="m3-btn m3-btn-outlined" onClick={refreshMeasurements}>
              <RefreshCw size={14} /> {tr("Refresh")}
            </button>
          </div>
          <p className="settings-option-desc" style={{ marginTop: "8px" }}>
            {tr("The last real text-speed tests: model, backend and measured tokens per second. No estimate.")}
          </p>
          {measurementsError && <div className="network-error" role="alert">{measurementsError}</div>}
          {measurements.length === 0 ? (
            <p className="settings-option-desc" style={{ marginTop: "10px" }}>{tr("No measurement yet. Send a message or run a backend test.")}</p>
          ) : (
            <div style={{ overflowX: "auto", marginTop: "10px" }}>
              <table className="measurement-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.78rem" }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--md-sys-color-outline)" }}>
                    <th style={{ padding: "6px 8px" }}>{tr("Model")}</th>
                    <th style={{ padding: "6px 8px" }}>{tr("Backend")}</th>
                    <th style={{ padding: "6px 8px", textAlign: "right" }}>{tr("Tokens/s")}</th>
                    <th style={{ padding: "6px 8px" }}>{tr("Date")}</th>
                  </tr>
                </thead>
                <tbody>
                  {measurements.map((row, index) => (
                    <tr key={`${row.model}-${row.createdAt}-${index}`} style={{ borderTop: "1px solid var(--md-sys-color-outline-variant)" }}>
                      <td style={{ padding: "6px 8px", overflowWrap: "anywhere" }}>{row.model}</td>
                      <td style={{ padding: "6px 8px" }}>{row.backend}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{Number(row.tokensPerSecond).toFixed(2)}</td>
                      <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{row.createdAt ? new Date(row.createdAt).toLocaleString() : tr("Unknown")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CollapsibleCard>

      {/* Profiles & Users Section */}
      {renderProfilesSettings()}

      {/* Appearance & Themes Section */}
      {renderAppearanceSettings()}

      {/* Image Settings Section */}
      {renderImageSettings()}

      {/* Text Settings Section */}
      {renderTextSettings()}

      {/* Speech Settings Section */}
      {renderSpeechSettings()}

      {/* Text to Speech Settings Section */}
      {renderTtsSettings()}

      {/* Backup & Restore Section */}
      {renderBackupSettings()}

      {/* Storage on the USB key */}
      {renderStorageSettings()}

      {/* Phone & Network Access Section */}
      {renderNetworkSettings()}

      {/* Updates & Version Section */}
      {renderUpdatesSettings()}
    </div>
  );
}

export default memo(Settings);
