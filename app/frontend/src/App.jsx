/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Sidebar from "./components/Sidebar";
import { t, tr, useLanguage } from "./i18n";
import TopStatusBar from "./components/TopStatusBar";
import PwaInstall from "./components/PwaInstall";
import Generator from "./components/Generator";
import ModelManager from "./components/ModelManager";
import Settings from "./components/Settings";
import TextChat from "./components/TextChat";
import SpeechTranscriber from "./components/SpeechTranscriber";
import TextToSpeech from "./components/TextToSpeech";
import VideoGen from "./components/VideoGen";
import MusicStudio from "./components/MusicStudio";
import Install from "./components/Install";
import Plugins from "./components/Plugins";
import Agents from "./components/Agents";
import CodeAgent from "./components/CodeAgent";
import CoachStudio from "./components/CoachStudio";
import ControlCenter from "./components/ControlCenter";
import AgentStudio from "./components/AgentStudio";
import SetupWizard from "./components/SetupWizard";
import GettingStartedGuide from "./components/GettingStartedGuide";
import FirstSteps from "./components/FirstSteps";
import FirstLaunchCheck from "./components/FirstLaunchCheck";
import JarvisPanel, { JarvisFab } from "./components/JarvisPanel";
import ServerTab from "./components/ServerTab";
import TerminalTab from "./components/TerminalTab";
import Gallery from "./components/Gallery";
import CommandPalette from "./components/CommandPalette";
import ShortcutsSheet from "./components/ShortcutsSheet";
import { trapFocus } from "./utils/focusTrap.mjs";
import {
  Image as ImageIcon, MessageSquare, Mic, Volume2, Clapperboard, Images, FolderDown, Music,
  Server, Terminal, PackageCheck, Puzzle, Bot, Code2, Settings as SettingsIcon, Square, Sun,
  PanelLeft, DatabaseBackup, Target, Gauge, Sparkles, HelpCircle, AlertTriangle, Keyboard,
} from "lucide-react";
import { cleanupCandidates, formatBytes, getCleanupCandidates, getDiagnostics, getHardwareSpecs, getHealth, getTelemetry, getBackendOptions, getBackendStatus, listGeneratedOutputs, listLlmConversations, saveLlmConversation, deleteLlmConversation, clearLlmConversations, listSpeechTranscriptions, deleteSpeechTranscription, listTtsOutputs, deleteTtsOutput, stopServer, stopLlm, startLlm, getPlugins, getUiSettings, saveUiSettings, getLlmStatus } from "./services/api";
import { runShortcut, themeShortcutTarget } from "./utils/shortcuts.mjs";
import { nextRetryDelay } from "./utils/serverWatch.mjs";
import { collectUiSettings, applyUiSettings, PREFERRED_MODEL_KEY, WORK_FOLDER_KEY, REDUCE_MOTION_KEY } from "./utils/uiSettings.mjs";
import { consumeProfileReset, isProfileSwitchPending } from "./utils/profileStorage.mjs";
import {
  loadChatStore,
  saveChatStore,
  mergeConversations,
  limitConversations,
  renameConversation,
  removeConversation,
  pinConversation,
  archiveConversation,
  setConversationTags,
  readActiveConversationId,
  rememberActiveConversationId,
  forgetActiveConversationId,
  clearChatStore,
} from "./utils/chatStore.mjs";
import { sanitizeChatSettings } from "./utils/chatSettings.mjs";
import { readSidebarSectionOpen, saveSidebarSectionOpen } from "./utils/sidebarSections.mjs";
import { setLanguage } from "./i18n";
import "./App.css";
import "./ui.css";
// Loaded last: the phone layout must win over the desktop rules.
import "./mobile.css";

// The phone shell also covers phones in landscape (844x390, 932x430): the
// width alone would put them in the desktop/tablet layout with no room left.
const PHONE_LAYOUT_QUERY = "(max-width: 820px), (max-height: 520px) and (max-width: 950px)";

// Runs before the first useState initializer: after a profile switch the old
// user's browser mirror must not reach the new profile's screens.
consumeProfileReset();

function App() {
  const dialogResolverRef = useRef(null);
  const dialogRef = useRef(null);
  const [dialog, setDialog] = useState(null);
  // Re-renders the navigation and the screens the moment the language changes.
  const language = useLanguage();

  const closeDialog = useCallback((value) => {
    const resolver = dialogResolverRef.current;
    dialogResolverRef.current = null;
    setDialog(null);
    if (resolver) resolver(value);
  }, []);

  const showConfirm = useCallback((options = {}) => {
    const { title = tr("Confirm Action"), message, confirmLabel = "OK", cancelLabel = tr("Cancel"), danger = false } =
      typeof options === "string" ? { message: options } : options;
    return new Promise((resolve) => {
      dialogResolverRef.current = resolve;
      setDialog({ type: "confirm", title, message, confirmLabel, cancelLabel, danger });
    });
  }, []);

  const showAlert = useCallback((options = {}) => {
    // Older call sites passed a bare string. Treat it as the message instead
    // of opening an empty "Notice" dialog.
    const { title = tr("Notice"), message, confirmLabel = "OK", danger = false } =
      typeof options === "string" ? { message: options } : options;
    return new Promise((resolve) => {
      dialogResolverRef.current = resolve;
      setDialog({ type: "alert", title, message, confirmLabel, danger });
    });
  }, []);

  // Dialogs can always be dismissed with Escape and a backdrop click. Focus
  // stays inside the dialog while it is open and returns to its opener after
  // (1.90.0).
  const dialogOpen = Boolean(dialog);
  useEffect(() => {
    if (!dialogOpen) return undefined;
    const opener = typeof document !== "undefined" ? document.activeElement : null;
    return () => {
      if (opener && typeof opener.focus === "function" && document.contains(opener)) {
        setTimeout(() => { try { opener.focus(); } catch (_) {} }, 0);
      }
    };
  }, [dialogOpen]);

  useEffect(() => {
    if (!dialog) return;
    if (dialogRef.current) {
      try { dialogRef.current.focus(); } catch (_) {}
    }
    const onKeyDown = (event) => {
      if (event.key === "Tab") {
        trapFocus(event, document.querySelector(".app-dialog"));
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeDialog(dialog.type === "confirm" ? false : true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, closeDialog]);

  // Theme State
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem("theme");
    if (saved) return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  // Arabic reads right to left. Setting the document direction lets the browser
  // mirror the layout, the scrollbars and the text alignment at once.
  useEffect(() => {
    document.documentElement.setAttribute("dir", language === "ar" ? "rtl" : "ltr");
    document.documentElement.setAttribute("lang", language);
  }, [language]);

  // Navigation — the last tab you used is restored on reload
  const [activeTab, setActiveTab] = useState(() => {
    try {
      return localStorage.getItem("activeTab") || "chat";
    } catch (_) {
      return "generator";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("activeTab", activeTab);
    } catch (_) {}
  }, [activeTab]);

  // The optional setup wizard and the Jarvis panel live above every tab.
  const [setupOpen, setSetupOpen] = useState(false);
  const [jarvisOpen, setJarvisOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // First steps: five lines, shown once, in the interface language. The choice
  // is stored on the server, so it survives a closed browser and a new copy.
  const [firstStepsDismissed, setFirstStepsDismissed] = useState(false);
  const [uiSettingsReady, setUiSettingsReady] = useState(false);
  const [firstLaunchOpen, setFirstLaunchOpen] = useState(() => {
    try { return !localStorage.getItem("studio.firstLaunch.seen"); } catch (_) { return true; }
  });

  const closeGuide = useCallback(() => setGuideOpen(false), []);

  const openGuide = useCallback(() => setGuideOpen(true), []);

  const openModelsFromGuide = useCallback(() => {
    closeGuide();
    setActiveTab("models");
  }, [closeGuide]);

  // The first-run chat panel handles the first model or API. The setup wizard
  // stays available from Control Center and the command palette.

  const closeSetup = useCallback((finished) => {
    setSetupOpen(false);
    try { localStorage.setItem("setup.wizard.seen", "1"); } catch (_) {}
    if (finished) setActiveTab((current) => current || "generator");
  }, []);

  // Stable callback so the memoised top bar does not re-render on every poll.
  const navigateToTab = useCallback((tab) => {
    if (tab) setActiveTab(tab);
  }, []);

  // Plugin registry state (loaded from the server)
  const [plugins, setPlugins] = useState(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getPlugins();
        if (!cancelled) setPlugins(res.plugins || null);
      } catch (_) {
        if (!cancelled) setPlugins(null);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Prompts
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");

  // Model & Server Status
  const [activeModel, setActiveModel] = useState(null);
  const [serverRunning, setServerRunning] = useState(false);
  const [isStoppingServer, setIsStoppingServer] = useState(false);
  const [isLlmLoaded, setIsLlmLoaded] = useState(false);
  const [backendOptions, setBackendOptions] = useState({
    options: [{ id: "cpu", label: "CPU", available: true }],
    cudaAvailable: false,
    vulkanAvailable: false,
    defaultBackendType: "cpu",
  });
  const [health, setHealth] = useState(null);
  const [serverOffline, setServerOffline] = useState(false);
  const [retryIn, setRetryIn] = useState(0);
  const [cleanupItems, setCleanupItems] = useState([]);
  const [isReadinessBusy, setIsReadinessBusy] = useState(false);
  const [diagnosticsCopied, setDiagnosticsCopied] = useState(false);

  // Gallery History
  const [generatedImages, setGeneratedImages] = useState([]);

  // Generation status
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);

  // System Specifications & Telemetry
  const [specs, setSpecs] = useState({
    os_name: "Loading Specs...",
    cpu_name: "Loading Specs...",
    cpu_cores_physical: 4,
    cpu_cores_logical: 8,
    ram_total_gb: 0,
    gpu_name: "Loading Specs...",
  });

  const [telemetry, setTelemetry] = useState({
    cpu_usage: 0,
    ram_used_gb: 0,
    ram_total_gb: 0,
    gpu_name: "Detecting...",
    vram_used_gb: 0,
    vram_total_gb: 0,
  });

  // Default Image Constraints
  const [constraints, setConstraints] = useState({
    width: 1024,
    height: 1024,
    steps: 4,          // Recommended default steps for Flux.1 Schnell/Lightning
    npuSteps: 4,
    standardSteps: 20,
    cfgScale: 1.0,     // Recommended default CFG for Flux.1 Schnell
    sampler: "euler_a",
    seed: -1,
    denoisingStrength: 0.7,
    useGpu: true,
    useTaesd: true,
    useFlashAttn: true,
    useTiling: false,
    vaeTiling: true,
    vaeOnCpu: false,
    threads: 4,
    backendType: "auto",
  });

  const [textSettings, setTextSettings] = useState(() => {
    const saved = localStorage.getItem("textSettings");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...parsed,
          enableThinking: parsed.enableThinking === true,
          maxTokens: !parsed.maxTokens || parsed.maxTokens === 384 ? 1024 : parsed.maxTokens,
          responseTokenMode: parsed.responseTokenMode || "auto",
          cacheTypeK: parsed.cacheTypeK === "q4_0" ? "q8_0" : parsed.cacheTypeK,
          cacheTypeV: parsed.cacheTypeV === "q4_0" ? "q8_0" : parsed.cacheTypeV,
        };
      } catch (_) {}
    }
    return {
      contextSize: 0,
      temperature: 0.7,
      systemPrompt: "You are a helpful local AI assistant.",
      threads: Math.max(4, Math.min(16, (navigator.hardwareConcurrency || 4) - 2)),
      enableThinking: false,
      // New performance settings
      gpuLayers: -1,
      maxTokens: 1024,
      responseTokenMode: "auto",
      topP: 0.95,
      topK: 40,
      minP: 0.05,
      repeatPenalty: 1.1,
      seed: null,
      performanceProfile: "balanced",
      flashAttn: true,
      cacheTypeK: "q8_0",
      cacheTypeV: "q8_0",
      mlock: false,
      mmap: true,
      cachePrompt: true,
      defragThold: 0.1,
      batchSize: 512,
      ubatchSize: 512,
      preferredBackend: "auto",
    };
  });

  useEffect(() => {
    localStorage.setItem("textSettings", JSON.stringify(textSettings));
  }, [textSettings]);

  const [speechSettings, setSpeechSettings] = useState(() => {
    const saved = localStorage.getItem("speechSettings");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          language: parsed.language || "auto",
          threads: Math.max(1, Math.min(32, Number(parsed.threads) || Math.max(1, Math.min(8, navigator.hardwareConcurrency || 4)))),
          backendPreference: ["auto", "vulkan", "metal", "cpu"].includes(parsed.backendPreference) ? parsed.backendPreference : "auto",
          translate: parsed.translate === true,
        };
      } catch (_) {}
    }
    return {
      language: "auto",
      threads: Math.max(1, Math.min(8, navigator.hardwareConcurrency || 4)),
      backendPreference: "auto",
      translate: false,
    };
  });

  useEffect(() => {
    localStorage.setItem("speechSettings", JSON.stringify(speechSettings));
  }, [speechSettings]);

  const [ttsSettings, setTtsSettings] = useState(() => {
    const saved = localStorage.getItem("ttsSettings");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          model: parsed.model || "",
          voice: parsed.voice || "ff_siwis",
          speed: Math.max(0.5, Math.min(2, Number(parsed.speed) || 1)),
        };
      } catch (_) {}
    }
    return {
      model: "",
      voice: "ff_siwis",
      speed: 1,
    };
  });

  useEffect(() => {
    localStorage.setItem("ttsSettings", JSON.stringify(ttsSettings));
  }, [ttsSettings]);



  // Lifted Chat History States. The local store is read during the first
  // render, so a reload shows the conversation before the server answers.
  const [initialChat] = useState(() => {
    const loaded = loadChatStore();
    return {
      conversations: loaded.conversations,
      activeId: readActiveConversationId(loaded.conversations),
    };
  });
  const [conversations, setConversations] = useState(initialChat.conversations);
  const [activeConversationId, setActiveConversationId] = useState(initialChat.activeId);
  const [chatSaveError, setChatSaveError] = useState(null);
  const [chatHydrated, setChatHydrated] = useState(false);
  const [showHistory, setShowHistory] = useState(() => readSidebarSectionOpen("chat"));

  useEffect(() => {
    saveSidebarSectionOpen("chat", showHistory);
  }, [showHistory]);
  const [sidebarVisible, setSidebarVisible] = useState(() => {
    const saved = localStorage.getItem("sidebarVisible");
    return saved !== "false";
  });
  const [isPhoneLayout, setIsPhoneLayout] = useState(() => (
    typeof window !== "undefined" && window.matchMedia(PHONE_LAYOUT_QUERY).matches
  ));
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileToggleRef = useRef(null);
  const mobileDrawerRef = useRef(null);

  // 1.96.0 — closing the phone drawer gives focus back to the menu button
  // before the drawer becomes inert, so focus never falls to the page body.
  const closeMobileNav = useCallback(() => {
    const toggle = mobileToggleRef.current;
    if (toggle && typeof toggle.focus === "function") {
      try { toggle.focus({ preventScroll: true }); } catch (_) {
        try { toggle.focus(); } catch (__) {}
      }
    }
    setMobileNavOpen(false);
  }, []);

  // Keep the app exactly as tall as the visible page. On a phone the visual
  // viewport shrinks when the keyboard opens, so the composer stays above it.
  useEffect(() => {
    const media = window.matchMedia(PHONE_LAYOUT_QUERY);
    const onLayout = () => {
      setIsPhoneLayout(media.matches);
      if (!media.matches) setMobileNavOpen(false);
    };
    media.addEventListener?.("change", onLayout);

    const viewport = window.visualViewport;
    const setAppHeight = () => {
      const height = viewport?.height || window.innerHeight;
      document.documentElement.style.setProperty("--app-visible-height", `${Math.round(height)}px`);
    };
    setAppHeight();
    viewport?.addEventListener("resize", setAppHeight);
    viewport?.addEventListener("scroll", setAppHeight);
    window.addEventListener("resize", setAppHeight);
    return () => {
      media.removeEventListener?.("change", onLayout);
      viewport?.removeEventListener("resize", setAppHeight);
      viewport?.removeEventListener("scroll", setAppHeight);
      window.removeEventListener("resize", setAppHeight);
    };
  }, []);

  const toggleNavigation = useCallback(() => {
    if (isPhoneLayout) {
      if (mobileNavOpen) closeMobileNav();
      else setMobileNavOpen(true);
    } else {
      setSidebarVisible((visible) => !visible);
    }
  }, [isPhoneLayout, mobileNavOpen, closeMobileNav]);

  // 1.96.0 — the phone drawer takes focus when it opens, keeps Tab / Shift+Tab
  // inside, closes with Escape and returns focus to the menu button. A dialog
  // opened on top keeps its own keys.
  useEffect(() => {
    if (!isPhoneLayout || !mobileNavOpen) return undefined;
    const drawer = mobileDrawerRef.current;
    const timer = setTimeout(() => {
      const closeButton = drawer?.querySelector(".sidebar-mobile-close");
      const target = closeButton || drawer;
      if (target && typeof target.focus === "function") {
        try { target.focus({ preventScroll: true }); } catch (_) {}
      }
    }, 30);
    const MODAL_SELECTOR = ".app-dialog, .guide-panel, .chat-conversations-panel, .jw-panel, .activity-popover, .guided-models, .first-launch-panel, .sc-modal, .coach-sheet, .gallery-lightbox";
    const onKeyDown = (event) => {
      if (document.querySelector(MODAL_SELECTOR)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeMobileNav();
        return;
      }
      if (event.key === "Tab") {
        if (trapFocus(event, mobileDrawerRef.current)) event.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [isPhoneLayout, mobileNavOpen, closeMobileNav]);

  useEffect(() => {
    localStorage.setItem("sidebarVisible", String(sidebarVisible));
  }, [sidebarVisible]);

  const [fontSize, setFontSize] = useState(() => {
    const saved = localStorage.getItem("fontSize");
    return saved ? Number(saved) : 16;
  });

  // Saved choices restored on the next opening in this browser or another one.
  const [preferredModel, setPreferredModel] = useState(() => {
    try { return localStorage.getItem(PREFERRED_MODEL_KEY) || ""; } catch (_) { return ""; }
  });
  const [workFolder, setWorkFolder] = useState(() => {
    try { return localStorage.getItem(WORK_FOLDER_KEY) || ""; } catch (_) { return ""; }
  });

  useEffect(() => {
    try {
      if (preferredModel) localStorage.setItem(PREFERRED_MODEL_KEY, preferredModel);
      else localStorage.removeItem(PREFERRED_MODEL_KEY);
    } catch (_) {}
  }, [preferredModel]);

  useEffect(() => {
    try {
      if (workFolder) localStorage.setItem(WORK_FOLDER_KEY, workFolder);
      else localStorage.removeItem(WORK_FOLDER_KEY);
    } catch (_) {}
  }, [workFolder]);

  useEffect(() => {
    document.documentElement.style.setProperty("--app-font-size", `${fontSize}px`);
    localStorage.setItem("fontSize", String(fontSize));
  }, [fontSize]);

  const [reduceMotion, setReduceMotion] = useState(() => {
    try { return localStorage.getItem(REDUCE_MOTION_KEY) === "true"; } catch (_) { return false; }
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-reduce-motion", reduceMotion ? "true" : "false");
    try { localStorage.setItem(REDUCE_MOTION_KEY, String(reduceMotion)); } catch (_) {}
  }, [reduceMotion]);

  // Restore the interface settings kept on the server, then keep that copy
  // current so a backup always holds the settings on screen.
  useEffect(() => {
    let cancelled = false;
    getUiSettings()
      .then((settings) => {
        if (cancelled) return;
        const changed = applyUiSettings(settings);
        if (settings.theme && (changed.includes("theme") || !localStorage.getItem("theme"))) setTheme(settings.theme);
        if (settings.fontSize) setFontSize(Number(settings.fontSize));
        if (typeof settings.reduceMotion === "boolean") setReduceMotion(settings.reduceMotion);
        if (settings.sidebarVisible !== undefined) setSidebarVisible(settings.sidebarVisible === true);
        if (settings.language) setLanguage(settings.language);
        if (settings.textSettings) setTextSettings((prev) => ({ ...prev, ...settings.textSettings }));
        if (typeof settings.preferredModel === "string") setPreferredModel(settings.preferredModel);
        if (typeof settings.workFolder === "string") setWorkFolder(settings.workFolder);
        if (settings.speechSettings) setSpeechSettings((prev) => ({ ...prev, ...settings.speechSettings }));
        if (settings.ttsSettings) setTtsSettings((prev) => ({ ...prev, ...settings.ttsSettings }));
        setFirstStepsDismissed(settings.firstStepsDismissed === true);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setUiSettingsReady(true);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!uiSettingsReady) return undefined;
    const timer = setTimeout(() => {
      // The server already serves the new profile: an old debounced write
      // must not put this user's settings into it.
      if (isProfileSwitchPending()) return;
      saveUiSettings({ ...collectUiSettings(), reduceMotion, preferredModel, workFolder, firstStepsDismissed })
        .catch((err) => console.warn("Could not save interface settings:", err));
    }, 900);
    return () => clearTimeout(timer);
  }, [uiSettingsReady, theme, fontSize, reduceMotion, sidebarVisible, language, textSettings, speechSettings, ttsSettings, preferredModel, workFolder, firstStepsDismissed]);

  const dismissFirstSteps = useCallback(() => {
    setFirstStepsDismissed(true);
    try { localStorage.setItem("studio.firstSteps.dismissed", "1"); } catch (_) {}
    saveUiSettings({ ...collectUiSettings(), firstStepsDismissed: true }).catch((err) => {
      showAlert({ title: tr("Could not save this choice"), message: err.message || String(err), danger: true });
    });
  }, [showAlert]);

  // Command palette (Ctrl/Cmd+Shift+K) and the global shortcuts.
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [chatSearchSignal, setChatSearchSignal] = useState(0);
  const [newChatSignal, setNewChatSignal] = useState(0);
  const [exportSignal, setExportSignal] = useState(0);

  // Global keyboard shortcuts, all read from the same list as the Help sheet.
  // Enter, Shift+Enter and Escape stay in TextChat because they depend on the draft.
  useEffect(() => {
    const onKeyDown = (event) => {
      runShortcut(event, {
        search: (e) => {
          e.preventDefault();
          setActiveTab("chat");
          setChatSearchSignal((value) => value + 1);
        },
        palette: (e) => { e.preventDefault(); setPaletteOpen((previous) => !previous); },
        new: (e) => {
          e.preventDefault();
          setActiveTab("chat");
          setNewChatSignal((value) => value + 1);
        },
        export: (e) => {
          e.preventDefault();
          setActiveTab("chat");
          setExportSignal((value) => value + 1);
        },
        sidebar: (e) => { e.preventDefault(); toggleNavigation(); },
        theme: (e) => { e.preventDefault(); setTheme((previous) => themeShortcutTarget(previous)); },
        jarvis: (e) => { e.preventDefault(); setJarvisOpen((value) => !value); },
        help: (e) => { e.preventDefault(); setShortcutsOpen((value) => !value); },
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleNavigation]);

  // The local engine state stays visible on every tab (1.68.0).
  const [engine, setEngine] = useState({ state: "idle", model: "", error: "" });
  const [llmStatus, setLlmStatus] = useState({ ready: false, running: false, port: null, model: "", settings: {} });
  const [isLlmBusy, setIsLlmBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const status = await getLlmStatus();
        if (cancelled || !status) return;
        if (status.engine) setEngine(status.engine);
        setLlmStatus({
          ready: Boolean(status.ready),
          running: Boolean(status.running),
          port: Number(status.port) || null,
          model: String(status.settings?.model || status.engine?.model || ""),
          settings: status.settings && typeof status.settings === "object" ? status.settings : {},
        });
      } catch (_) {}
    };
    tick();
    const timer = setInterval(tick, 4000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const stopGeneration = useCallback(() => {
    window.dispatchEvent(new CustomEvent("studio:stop-generation"));
  }, []);
  const [speechTranscriptions, setSpeechTranscriptions] = useState([]);
  const [selectedSpeechTranscript, setSelectedSpeechTranscript] = useState(null);
  const [showSpeechHistory, setShowSpeechHistory] = useState(() => readSidebarSectionOpen("speech"));
  const [ttsOutputs, setTtsOutputs] = useState([]);
  const [selectedTtsOutput, setSelectedTtsOutput] = useState(null);
  const [showTtsHistory, setShowTtsHistory] = useState(() => readSidebarSectionOpen("tts"));

  useEffect(() => {
    saveSidebarSectionOpen("speech", showSpeechHistory);
  }, [showSpeechHistory]);

  useEffect(() => {
    saveSidebarSectionOpen("tts", showTtsHistory);
  }, [showTtsHistory]);

  const sanitizeMessageForStorage = (message) => {
    if (!Array.isArray(message?.content)) return message;
    return {
      ...message,
      content: message.content.map((item) => {
        if (item?.type !== "image_url") return item;
        return {
          type: "text",
          text: "[Attached image omitted from saved chat history]",
        };
      }),
    };
  };

  const sanitizeConversationForStorage = (conversation) => ({
    ...conversation,
    messages: Array.isArray(conversation.messages)
      ? conversation.messages.map(sanitizeMessageForStorage)
      : [],
  });

  const persistConversation = (conversation) => {
    const compactConversation = sanitizeConversationForStorage(conversation);
    try {
      return saveLlmConversation(compactConversation)
        .then(() => {
          setChatSaveError((current) => (current?.id === conversation.id ? null : current));
        })
        .catch((err) => {
          console.warn("Could not save chat history to app folder:", err);
          setChatSaveError({
            id: conversation.id,
            message: err.message || String(err),
            code: err.code || "",
          });
        });
    } catch (err) {
      console.warn("Could not save chat history:", err);
      setChatSaveError({ id: conversation.id, message: err.message || String(err), code: err.code || "" });
      return Promise.resolve();
    }
  };

  useEffect(() => {
    if (!chatHydrated) return;
    saveChatStore(conversations);
  }, [conversations, chatHydrated]);

  useEffect(() => {
    if (!chatHydrated) return;
    if (activeConversationId) rememberActiveConversationId(activeConversationId);
    else forgetActiveConversationId();
  }, [activeConversationId, chatHydrated]);

  useEffect(() => {
    let cancelled = false;
    async function loadConversations() {
      const local = loadChatStore();
      let diskConversations = [];
      try {
        diskConversations = await listLlmConversations();
      } catch (err) {
        console.warn("Could not load chat history from app folder:", err);
      }
      if (cancelled) return;

      const merged = mergeConversations(local.conversations, diskConversations);
      setConversations(merged);
      setActiveConversationId((previous) => (
        previous && merged.some((conversation) => conversation.id === previous)
          ? previous
          : readActiveConversationId(merged)
      ));
      setChatHydrated(true);

      // The browser copy can be newer than the app folder copy (for example
      // after a closed tab). Send those conversations back to the server.
      const diskById = new Map(diskConversations.map((conversation) => [conversation.id, conversation]));
      for (const conversation of merged) {
        const remote = diskById.get(conversation.id);
        if (!remote || Number(conversation.timestamp) > Number(remote.timestamp)) {
          persistConversation(conversation);
        }
      }
      const kept = new Set(merged.map((conversation) => conversation.id));
      for (const conversation of diskConversations) {
        if (!kept.has(conversation.id)) {
          deleteLlmConversation(conversation.id).catch((err) => {
            console.warn("Could not prune old chat history:", err);
          });
        }
      }
    }
    loadConversations();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveConversationState = useCallback((id, msgs, modelName, newTitle = null, chatSettings = null) => {
    setConversations((prev) => {
      const existing = prev.find((conversation) => conversation.id === id);
      const timestamp = Date.now();
      const settings = chatSettings
        ? sanitizeChatSettings(chatSettings)
        : existing?.chatSettings;
      const conversation = existing
        ? {
            ...existing,
            messages: msgs,
            timestamp,
            model: modelName,
            ...(newTitle ? { title: newTitle } : {}),
            ...(settings ? { chatSettings: settings } : {}),
          }
        : {
            id,
            title: newTitle || "Chat Session",
            model: modelName,
            messages: msgs,
            timestamp,
            ...(settings ? { chatSettings: settings } : {}),
          };
      const raw = existing
        ? prev.map((item) => (item.id === id ? conversation : item))
        : [conversation, ...prev];
      const limited = limitConversations(raw);
      persistConversation(conversation);
      const kept = new Set(limited.map((item) => item.id));
      for (const dropped of raw) {
        if (!kept.has(dropped.id)) {
          deleteLlmConversation(dropped.id).catch(() => {});
        }
      }
      return limited;
    });
  }, []);

  const retryChatSave = useCallback(() => {
    const conversation = conversations.find((item) => item.id === chatSaveError?.id);
    if (conversation) persistConversation(conversation);
  }, [conversations, chatSaveError]);

  const handleRenameConversation = useCallback((id, title) => {
    const clean = String(title || "").trim().slice(0, 160);
    if (!clean) return false;
    setConversations((prev) => {
      const next = renameConversation(prev, id, clean);
      const target = next.find((conversation) => conversation.id === id);
      if (target) persistConversation(target);
      return next;
    });
    return true;
  }, []);

  const handlePinConversation = useCallback((id, pinned) => {
    setConversations((prev) => {
      const next = pinConversation(prev, id, pinned);
      const target = next.find((conversation) => conversation.id === id);
      if (target) persistConversation(target);
      return next;
    });
  }, []);

  const handleTagConversation = useCallback((id, tags) => {
    setConversations((prev) => {
      const next = setConversationTags(prev, id, tags);
      const target = next.find((conversation) => conversation.id === id);
      if (target) persistConversation(target);
      return next;
    });
  }, []);

  const handleArchiveConversation = useCallback((id, archived) => {
    setConversations((prev) => {
      const next = archiveConversation(prev, id, archived);
      const target = next.find((conversation) => conversation.id === id);
      if (target) persistConversation(target);
      return next;
    });
  }, []);

  const handleDeleteConversation = useCallback(async (id, e) => {
    if (e) e.stopPropagation();
    const title = conversations.find((conversation) => conversation.id === id)?.title || tr("Untitled chat");
    const ok = await showConfirm({
      title: tr("Delete conversation?"),
      message: `${title} — ${tr("Delete this conversation from this browser and the app folder? It cannot be undone.")}`,
      confirmLabel: tr("Delete"),
      danger: true,
    });
    if (!ok) return false;
    setConversations((prev) => removeConversation(prev, id));
    deleteLlmConversation(id).catch((err) => {
      console.warn("Could not delete chat history from app folder:", err);
    });
    if (activeConversationId === id) {
      setActiveConversationId(null);
      forgetActiveConversationId();
    }
    return true;
  }, [conversations, activeConversationId, showConfirm]);

  const handleClearConversations = useCallback(async () => {
    const ok = await showConfirm({
      title: tr("Delete all conversations?"),
      message: tr("This deletes every saved chat from this browser and the app folder. It cannot be undone."),
      confirmLabel: tr("Delete all"),
      danger: true,
    });
    if (!ok) return false;
    setConversations([]);
    setActiveConversationId(null);
    clearChatStore();
    forgetActiveConversationId();
    try {
      await clearLlmConversations();
    } catch (err) {
      console.warn("Could not clear chat history from app folder:", err);
    }
    return true;
  }, [showConfirm]);

  const refreshSpeechTranscriptions = useCallback(async () => {
    try {
      const list = await listSpeechTranscriptions();
      setSpeechTranscriptions(list);
    } catch (err) {
      console.warn("Could not load speech transcriptions:", err);
      setSpeechTranscriptions([]);
    }
  }, []);

  const handleDeleteSpeechTranscription = useCallback(async (item, e) => {
    if (e) e.stopPropagation();
    const itemId = item.filename || item.metadata || item.textFile;
    if (!itemId) return false;
    const name = item.displayName || item.sourceFilename || tr("this transcription");

    const ok = await showConfirm({
      title: tr("Delete Transcription"),
      message: `${name} — ${tr("Delete this transcription from the app folder? It cannot be undone.")}`,
      confirmLabel: tr("Delete"),
      danger: true
    });
    if (!ok) return false;

    try {
      await deleteSpeechTranscription(itemId);
      
      setSelectedSpeechTranscript((prev) => {
        if (prev) {
          const prevId = prev.filename || prev.metadata || prev.textFile;
          if (prevId === itemId) return null;
        }
        return prev;
      });

      await refreshSpeechTranscriptions();
      return true;
    } catch (err) {
      console.error("Failed to delete speech transcription:", err);
      showAlert({ title: tr("Delete Failed"), message: err.message || String(err), danger: true });
      return false;
    }
  }, [showConfirm, showAlert, setSelectedSpeechTranscript, refreshSpeechTranscriptions]);

  useEffect(() => {
    refreshSpeechTranscriptions();
  }, [refreshSpeechTranscriptions]);

  const refreshTtsOutputs = useCallback(async () => {
    try {
      const list = await listTtsOutputs();
      setTtsOutputs(list);
    } catch (err) {
      console.warn("Could not load TTS outputs:", err);
      setTtsOutputs([]);
    }
  }, []);

  const handleDeleteTtsOutput = useCallback(async (item, e) => {
    if (e) e.stopPropagation();
    const itemId = item.filename || item.metadata;
    if (!itemId) return false;
    const name = item.displayName || item.audioFile || tr("this audio file");

    const ok = await showConfirm({
      title: tr("Delete TTS Output"),
      message: `${name} — ${tr("Delete this audio file from the app folder? It cannot be undone.")}`,
      confirmLabel: tr("Delete"),
      danger: true
    });
    if (!ok) return false;

    try {
      await deleteTtsOutput(itemId);
      setSelectedTtsOutput((prev) => {
        if (prev) {
          const prevId = prev.filename || prev.metadata;
          if (prevId === itemId) return null;
        }
        return prev;
      });
      await refreshTtsOutputs();
      return true;
    } catch (err) {
      console.error("Failed to delete TTS output:", err);
      showAlert({ title: tr("Delete Failed"), message: err.message || String(err), danger: true });
      return false;
    }
  }, [showConfirm, showAlert, refreshTtsOutputs]);

  useEffect(() => {
    refreshTtsOutputs();
  }, [refreshTtsOutputs]);

  // Load hardware specifications on mount
  useEffect(() => {
    async function loadSpecs() {
      try {
        const hardware = await getHardwareSpecs();
        const backendInfo = await getBackendOptions();
        setBackendOptions(backendInfo);
        setSpecs(hardware);
        // Default CPU threads count to match physical cores
        setConstraints((prev) => ({
          ...prev,
          threads: hardware.cpu_cores_physical || 4,
          backendType: prev.backendType === "auto" ? backendInfo.defaultBackendType || "cpu" : prev.backendType,
          useGpu: (prev.backendType === "auto" ? backendInfo.defaultBackendType : prev.backendType) !== "cpu",
        }));
        setTextSettings((prev) => ({
          ...prev,
          threads: prev.threads || hardware.cpu_cores_physical || 4
        }));
      } catch (err) {
        console.error("Error fetching hardware specs:", err);
      }
    }
    loadSpecs();
  }, []);

  const refreshReadiness = useCallback(async () => {
    setIsReadinessBusy(true);
    try {
      const [healthInfo, candidates] = await Promise.all([
        getHealth(),
        getCleanupCandidates().catch(() => []),
      ]);
      setHealth(healthInfo);
      setCleanupItems(candidates);
    } finally {
      setIsReadinessBusy(false);
    }
  }, []);

  useEffect(() => {
    refreshReadiness();
  }, [refreshReadiness]);

  // The server can stop while a page is open. Say it clearly, retry with a
  // growing delay, and hide the banner as soon as /api/health answers again.
  // No workspace is unmounted, so the text in the composer stays where it is.
  useEffect(() => {
    let cancelled = false;
    let timer = null;
    let ticker = null;
    let attempt = 0;

    const stopTicker = () => {
      if (ticker) clearInterval(ticker);
      ticker = null;
    };

    const check = async () => {
      const report = await getHealth();
      if (cancelled) return;
      setHealth(report);
      // A report can be ok:false because an install check failed. The banner
      // is only for a server that does not answer at all.
      if (report.reachable) {
        attempt = 0;
        setServerOffline(false);
        setRetryIn(0);
        stopTicker();
        timer = setTimeout(check, 5000);
        return;
      }
      setServerOffline(true);
      const delay = nextRetryDelay(attempt);
      attempt += 1;
      const deadline = Date.now() + delay * 1000;
      setRetryIn(delay);
      stopTicker();
      ticker = setInterval(() => {
        setRetryIn(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
      }, 1000);
      timer = setTimeout(() => {
        stopTicker();
        check();
      }, delay * 1000);
    };

    check();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      stopTicker();
    };
  }, []);

  const copyDiagnostics = useCallback(async () => {
    try {
      const diagnostics = await getDiagnostics();
      await navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2));
      setDiagnosticsCopied(true);
      setTimeout(() => setDiagnosticsCopied(false), 1800);
    } catch (err) {
      showAlert({ title: tr("Diagnostics Failed"), message: err.message || String(err), danger: true });
    }
  }, [showAlert]);

  const cleanupSafeItems = useCallback(async () => {
    if (cleanupItems.length === 0) return;
    const totalBytes = cleanupItems.reduce((sum, item) => sum + Number(item.sizeBytes || 0), 0);
    const ok = await showConfirm({
      title: tr("Clean Safe Files?"),
      message: `${tr("Delete these temporary and cache files?")}\n${tr("Items")}: ${cleanupItems.length}\n${tr("Space freed")}: ~${formatBytes(totalBytes)}\n\n${tr("Models and generated outputs are not included.")}`,
      confirmLabel: tr("Clean"),
      danger: true,
    });
    if (!ok) return;

    setIsReadinessBusy(true);
    try {
      await cleanupCandidates(cleanupItems.map((item) => item.id));
      await refreshReadiness();
    } catch (err) {
      showAlert({ title: tr("Cleanup Failed"), message: err.message || String(err), danger: true });
    } finally {
      setIsReadinessBusy(false);
    }
  }, [cleanupItems, refreshReadiness, showAlert, showConfirm]);

  useEffect(() => {
    async function loadSavedOutputs() {
      const outputs = await listGeneratedOutputs();
      setGeneratedImages(outputs);
    }
    loadSavedOutputs();
  }, []);

  // Save active model configuration to localStorage for persistence across reloads
  useEffect(() => {
    if (activeModel) {
      localStorage.setItem("active-model", activeModel);
    } else {
      localStorage.removeItem("active-model");
    }
  }, [activeModel]);

  // Check if server is already running on mount (handles page refresh and startup lag)
  useEffect(() => {
    let checkInterval = null;

    async function checkServerRunning() {
      const status = await getBackendStatus();
      const isRunning = Boolean(status.ready);
      if (isRunning) {
        if (checkInterval) clearInterval(checkInterval);

        const savedModel = localStorage.getItem("active-model");
        if (savedModel) {
          setActiveModel(savedModel);
          setServerRunning(true);
        } else {
          // Query the active model from status if possible, otherwise use fallback
          try {
            if (status && status.settings && status.settings.model) {
              const modelName = status.settings.model.split(/[\\/]/).pop();
              setActiveModel(modelName);
            }
          } catch (_) {}
          setServerRunning(true);
        }
      } else {
        // If server is not running, check if they had a simulated model active in browser mode
        const isTauriDesktop = typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;
        if (!isTauriDesktop) {
          const savedModel = localStorage.getItem("active-model");
          if (savedModel) {
            setActiveModel(savedModel);
            setServerRunning(false);
          }
        }
      }
    }

    checkServerRunning();
    // Poll every 2 seconds to auto-detect when the backend becomes ready
    checkInterval = setInterval(checkServerRunning, 2000);

    return () => {
      if (checkInterval) clearInterval(checkInterval);
    };
  }, []);

  // Poll system telemetry usage statistics on interval
  useEffect(() => {
    async function updateTelemetry() {
      try {
        const stats = await getTelemetry();
        setTelemetry((prev) => (
          prev.cpu_usage === stats.cpu_usage &&
          prev.ram_used_gb === stats.ram_used_gb &&
          prev.ram_total_gb === stats.ram_total_gb &&
          prev.gpu_name === stats.gpu_name &&
          prev.vram_used_gb === stats.vram_used_gb &&
          prev.vram_total_gb === stats.vram_total_gb
            ? prev
            : stats
        ));
      } catch (err) {
        // Telemetry errors ignored
      }
    }

    updateTelemetry();
    const interval = setInterval(updateTelemetry, 1500); // Poll every 1.5 seconds

    return () => clearInterval(interval);
  }, []);

  // Sync active model settings default parameters
  useEffect(() => {
    if (activeModel) {
      const name = activeModel.toLowerCase();
      if (name.includes("lcm-dreamshaper-v7-fp16")) {
        setConstraints((prev) => ({
          ...prev,
          steps: 4,
          npuSteps: 4,
          cfgScale: 1.0,
          width: 512,
          height: 512,
          backendType: "openvino-npu",
          useGpu: true,
        }));
      } else if (name.includes("flux") || name.includes("schnell")) {
        setConstraints((prev) => ({
          ...prev,
          steps: 4,
          standardSteps: 4,
          cfgScale: 1.0,
          width: 1024,
          height: 1024,
        }));
      } else if (name.includes("lightning") || name.includes("turbo")) {
        setConstraints((prev) => ({
          ...prev,
          steps: 4,
          standardSteps: 4,
          cfgScale: 1.5,
          width: 1024,
          height: 1024,
        }));
      } else if (name.includes("sd15")) {
        setConstraints((prev) => ({
          ...prev,
          steps: 25,
          standardSteps: 25,
          cfgScale: 7.0,
          width: 512,
          height: 512,
        }));
      } else if (name.includes("sd35")) {
        setConstraints((prev) => ({
          ...prev,
          steps: 20,
          standardSteps: 20,
          cfgScale: 4.5,
          width: 1024,
          height: 1024,
        }));
      } else {
        // Fallback for custom or SD 1.x models (like CyberRealistic or arbitrary safetensors)
        setConstraints((prev) => ({
          ...prev,
          steps: 20,
          standardSteps: 20,
          cfgScale: 7.0,
          width: 512,
          height: 512,
        }));
      }
    }
  }, [activeModel]);

  // Tab contents are kept mounted to preserve loading/generation state when switching tabs

  const sidebarContent = useMemo(() => (
    <Sidebar
      drawerRef={mobileDrawerRef}
      collapsed={isPhoneLayout ? !mobileNavOpen : !sidebarVisible}
      activeTab={activeTab}
      onNavigate={(tab) => {
        setActiveTab(tab);
        if (isPhoneLayout) closeMobileNav();
      }}
      onCloseMobile={closeMobileNav}
      specs={specs}
      conversations={conversations}
      activeConversationId={activeConversationId}
      setActiveConversationId={setActiveConversationId}
      showHistory={showHistory}
      setShowHistory={setShowHistory}
      onDeleteConversation={handleDeleteConversation}
      speechTranscriptions={speechTranscriptions}
      selectedSpeechTranscript={selectedSpeechTranscript}
      setSelectedSpeechTranscript={setSelectedSpeechTranscript}
      showSpeechHistory={showSpeechHistory}
      setShowSpeechHistory={setShowSpeechHistory}
      onDeleteSpeechTranscription={handleDeleteSpeechTranscription}
      ttsOutputs={ttsOutputs}
      selectedTtsOutput={selectedTtsOutput}
      setSelectedTtsOutput={setSelectedTtsOutput}
      showTtsHistory={showTtsHistory}
      setShowTtsHistory={setShowTtsHistory}
      onDeleteTtsOutput={handleDeleteTtsOutput}
      plugins={plugins}
      language={language}
      onOpenHelp={openGuide}
      onOpenShortcuts={() => setShortcutsOpen(true)}
    />
  ), [isPhoneLayout, mobileNavOpen, sidebarVisible, activeTab, specs, conversations, activeConversationId, showHistory, handleDeleteConversation, speechTranscriptions, selectedSpeechTranscript, showSpeechHistory, handleDeleteSpeechTranscription, ttsOutputs, selectedTtsOutput, showTtsHistory, handleDeleteTtsOutput, plugins, language, openGuide, closeMobileNav]);

  const handleStopServer = useCallback(async () => {
    if (!serverRunning || isStoppingServer) return;
    setIsStoppingServer(true);
    try {
      await stopServer();
      setServerRunning(false);
      setActiveModel(null);
    } catch (err) {
      console.error("Failed to stop server:", err);
      showAlert({ title: tr("Stop Server Failed"), message: err.message || String(err), danger: true });
    } finally {
      setIsStoppingServer(false);
    }
  }, [serverRunning, isStoppingServer, showAlert]);

  const handleStopLlm = useCallback(async () => {
    if (isLlmBusy) return;
    setIsLlmBusy(true);
    try {
      await stopLlm();
      setEngine({ state: "idle", model: "", error: "" });
      setLlmStatus((previous) => ({ ...previous, ready: false, running: false }));
      showAlert({ title: tr("Local server stopped"), message: tr("The local model server is stopped. Start it again when you need it.") });
    } catch (err) {
      showAlert({ title: tr("Stop failed"), message: err.message || String(err), danger: true });
    } finally {
      setIsLlmBusy(false);
    }
  }, [isLlmBusy, showAlert]);

  const handleStartLlm = useCallback(async () => {
    if (isLlmBusy) return;
    const model = llmStatus.model || engine.model;
    if (!model) {
      showAlert({ title: tr("No model loaded"), message: tr("Load a text model in Model Manager first, then start the local server here."), danger: true });
      return;
    }
    setIsLlmBusy(true);
    try {
      await startLlm(model, llmStatus.settings || {});
      setEngine({ state: "ready", model, error: "" });
      setLlmStatus((previous) => ({ ...previous, ready: true, running: true, model }));
      showAlert({ title: tr("Local server started"), message: `${model} · ${tr("port")} ${llmStatus.port || ""}` });
    } catch (err) {
      showAlert({ title: tr("Start failed"), message: err.message || String(err), danger: true });
    } finally {
      setIsLlmBusy(false);
    }
  }, [isLlmBusy, llmStatus, engine.model, showAlert]);

  // Everything reachable from the command palette, respecting plugin gates.
  const paletteItems = useMemo(() => {
    const tabs = [
      { id: "generator", label: t("image"), hint: tr("Text-to-image & image-to-image"), icon: ImageIcon, gate: plugins?.imageGeneration },
      { id: "chat", label: t("chat"), hint: tr("Local LLM conversations"), icon: MessageSquare, gate: plugins?.textChat },
      { id: "control", label: t("control"), hint: tr("Auto model pilot, permissions, setup & USB migration"), icon: Gauge, gate: plugins?.studioControl },
      { id: "speech", label: t("speech"), hint: tr("Speech-to-text"), icon: Mic, gate: plugins?.speechRecognition },
      { id: "tts", label: t("tts"), hint: tr("Kokoro voices"), icon: Volume2, gate: plugins?.ttsSpeech },
      { id: "video", label: t("video"), hint: tr("Local frames or external API"), icon: Clapperboard, gate: plugins?.videoGeneration },
      { id: "music", label: t("music"), hint: tr("Procedural tracks + audio tools"), icon: Music, gate: plugins?.musicGeneration },
      { id: "gallery", label: t("gallery"), hint: tr("Saved images"), icon: Images },
      { id: "models", label: t("models"), hint: tr("Download & load models"), icon: FolderDown },
      { id: "server", label: t("server"), hint: tr("Runtime status & logs"), icon: Server },
      { id: "terminal", label: t("terminal"), hint: tr("Run shell commands"), icon: Terminal },
      { id: "install", label: t("install"), hint: tr("Component status"), icon: PackageCheck },
      { id: "plugins", label: t("plugins"), hint: tr("External plugins"), icon: Puzzle },
      { id: "code", label: t("code"), hint: tr("Built-in agent with file, shell and web tools"), icon: Code2 },
      { id: "agents", label: t("agents"), hint: tr("Coding agents"), icon: Bot, gate: plugins?.agents },
      { id: "coach", label: t("coach"), hint: tr("Plans, check-ins, habits, skills & MCP"), icon: Target, gate: plugins?.coaching },
      { id: "settings", label: t("settings"), hint: tr("Parameters & backup"), icon: SettingsIcon },
    ].filter((tab) => tab.gate?.enabled !== false);

    const list = tabs.map((tab) => ({
      id: `tab-${tab.id}`,
      label: tab.label,
      hint: tab.hint,
      icon: tab.icon,
      keywords: `open go to tab ${tab.id}`,
      run: () => setActiveTab(tab.id),
    }));

    list.push(
      { id: "action-jarvis", label: tr("Open Jarvis"), hint: tr("Voice & text commands for the whole studio"), icon: Sparkles, shortcut: "Ctrl J", keywords: "assistant command voice jarvis", gate: plugins?.jarvisMode, run: () => setJarvisOpen(true) },
      { id: "action-guide", label: tr("Getting started guide"), hint: tr("Four steps: USB drive, launch, model, write"), icon: HelpCircle, keywords: "help guide aide start first run usb model", run: openGuide },
      { id: "action-shortcuts", label: tr("Keyboard shortcuts"), hint: tr("Ctrl+/ opens this list. Enter sends, Escape stops a reply."), icon: Keyboard, shortcut: "Ctrl /", keywords: "keyboard keys raccourcis clavier help", run: () => setShortcutsOpen(true) },
      { id: "action-setup", label: tr("Setup wizard"), hint: tr("Suggested models, permissions, first run"), icon: Gauge, keywords: "setup wizard first run onboarding installer", run: () => setSetupOpen(true) },
      { id: "action-backup", label: tr("Backup & restore"), hint: tr("Open Settings → Backup & Restore"), icon: DatabaseBackup, keywords: "export import save archive restore", run: () => setActiveTab("settings") },
      { id: "action-sidebar", label: tr("Toggle sidebar"), icon: PanelLeft, shortcut: "Ctrl B", keywords: "hide show menu", run: toggleNavigation },
      { id: "action-theme", label: tr("Toggle light / dark theme"), icon: Sun, shortcut: "Ctrl ⇧ L", keywords: "appearance dark light", run: () => setTheme((previous) => themeShortcutTarget(previous)) },
    );

    if (serverRunning) {
      list.push({ id: "action-stop-server", label: tr("Stop local model server"), icon: Square, keywords: "unload kill", run: handleStopServer });
    }

    return list;
  }, [plugins, serverRunning, handleStopServer, openGuide, language, toggleNavigation]);

  const paletteVisibleItems = useMemo(
    () => paletteItems.filter((item) => item.gate?.enabled !== false),
    [paletteItems],
  );

  return (
    <div className={`app-container ${isPhoneLayout ? "phone-layout" : ""}`}>
      {isPhoneLayout && mobileNavOpen && (
        <button
          type="button"
          className="mobile-nav-scrim"
          aria-label={tr("Close navigation")}
          onClick={closeMobileNav}
        />
      )}
      {/* Sidebar with Navigation Rail & Specs */}
      {sidebarContent}

      {/* Main Panel */}
      <div className="main-content">
        {/* Top telemetry specs chips bar */}
        <TopStatusBar
          telemetry={telemetry}
          activeModel={activeModel}
          isLlmLoaded={isLlmLoaded}
          theme={theme}
          setTheme={setTheme}
          sidebarVisible={isPhoneLayout ? mobileNavOpen : sidebarVisible}
          onToggleSidebar={toggleNavigation}
          toggleRef={mobileToggleRef}
          onOpenPalette={() => setPaletteOpen(true)}
          engine={engine}
          llmStatus={llmStatus}
          health={health}
          serverOffline={serverOffline}
          onStopLlm={handleStopLlm}
          onStartLlm={handleStartLlm}
          isLlmBusy={isLlmBusy}
          onStopGeneration={stopGeneration}
          showTheme={plugins?.appearance?.enabled !== false}
          onNavigate={navigateToTab}
        />

        <PwaInstall />

        {serverOffline && (
          <div className="server-offline-banner" role="alert" aria-live="assertive">
            <AlertTriangle size={17} />
            <div>
              <strong>{tr("The local server is unreachable")}</strong>
              <span>
                {retryIn > 0
                  ? `${tr("Trying again in")} ${retryIn} s. ${tr("Your draft is kept.")}`
                  : tr("Trying again now. Your draft is kept.")}
              </span>
            </div>
          </div>
        )}

        {/* Dynamic Workspace Container */}
        {plugins?.imageGeneration?.enabled !== false && (
        <div style={{ display: activeTab === "generator" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <Generator
            prompt={prompt}
            setPrompt={setPrompt}
            negativePrompt={negativePrompt}
            setNegativePrompt={setNegativePrompt}
            constraints={constraints}
            setConstraints={setConstraints}
            activeModel={activeModel}
            generatedImages={generatedImages}
            setGeneratedImages={setGeneratedImages}
            isGenerating={isGenerating}
            setIsGenerating={setIsGenerating}
            generationProgress={generationProgress}
            setGenerationProgress={setGenerationProgress}
            setActiveTab={setActiveTab}
            showAlert={showAlert}
            showConfirm={showConfirm}
            specs={specs}
            textSettings={textSettings}
            plugins={plugins}
          />
        </div>
        )}

        <div style={{ display: activeTab === "models" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <ModelManager
            activeModel={activeModel}
            setActiveModel={setActiveModel}
            serverRunning={serverRunning}
            setServerRunning={setServerRunning}
            constraints={constraints}
            setConstraints={setConstraints}
            telemetry={telemetry}
            backendOptions={backendOptions}
            showAlert={showAlert}
            showConfirm={showConfirm}
            activeTab={activeTab}
            specs={specs}
            textSettings={textSettings}
            plugins={plugins}
          />
        </div>

        {plugins?.textChat?.enabled !== false && (
        <div style={{ display: activeTab === "chat" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <TextChat
            specs={specs}
            showAlert={showAlert}
            showConfirm={showConfirm}
            textSettings={textSettings}
            setTextSettings={setTextSettings}
            setActiveModel={setActiveModel}
            setServerRunning={setServerRunning}
            conversations={conversations}
            setConversations={setConversations}
            activeConversationId={activeConversationId}
            setActiveConversationId={setActiveConversationId}
            preferredModel={preferredModel}
            onPreferredModelChange={setPreferredModel}
            searchSignal={chatSearchSignal}
            newChatSignal={newChatSignal}
            exportSignal={exportSignal}
            saveConversationState={saveConversationState}
            saveError={chatSaveError}
            onRetrySave={retryChatSave}
            onDismissSaveError={() => setChatSaveError(null)}
            onRenameConversation={handleRenameConversation}
            onPinConversation={handlePinConversation}
            onArchiveConversation={handleArchiveConversation}
            onTagConversation={handleTagConversation}
            onDeleteConversation={handleDeleteConversation}
            onClearConversations={handleClearConversations}
            setIsLlmLoaded={setIsLlmLoaded}
            onNavigate={setActiveTab}
            plugins={plugins}
          />
        </div>
        )}

        {plugins?.speechRecognition?.enabled !== false && (
        <div style={{ display: activeTab === "speech" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <SpeechTranscriber
            showAlert={showAlert}
            showConfirm={showConfirm}
            selectedTranscript={selectedSpeechTranscript}
            onTranscriptionsChanged={refreshSpeechTranscriptions}
            speechSettings={speechSettings}
            setSpeechSettings={setSpeechSettings}
          />
        </div>
        )}

        {plugins?.ttsSpeech?.enabled !== false && (
        <div style={{ display: activeTab === "tts" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <TextToSpeech
            showAlert={showAlert}
            showConfirm={showConfirm}
            selectedOutput={selectedTtsOutput}
            onOutputsChanged={refreshTtsOutputs}
            ttsSettings={ttsSettings}
            setTtsSettings={setTtsSettings}
            plugins={plugins}
          />
        </div>
        )}

        {plugins?.videoGeneration?.enabled !== false && (
          <div style={{ display: activeTab === "video" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
            <VideoGen
              showAlert={showAlert}
              showConfirm={showConfirm}
              plugins={plugins}
            />
          </div>
        )}

        {plugins?.musicGeneration?.enabled !== false && (
          <div style={{ display: activeTab === "music" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
            <MusicStudio showAlert={showAlert} showConfirm={showConfirm} />
          </div>
        )}

        <div style={{ display: activeTab === "gallery" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <Gallery showAlert={showAlert} />
        </div>

        <div style={{ display: activeTab === "server" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <ServerTab showAlert={showAlert} />
        </div>

        <div style={{ display: activeTab === "terminal" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <TerminalTab showAlert={showAlert} />
        </div>

        <div style={{ display: activeTab === "install" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <Install showAlert={showAlert} plugins={plugins} />
        </div>

        <div style={{ display: activeTab === "plugins" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <Plugins showAlert={showAlert} onPluginsChange={setPlugins} />
        </div>
        {plugins?.agents?.enabled !== false && (
          <div style={{ display: activeTab === "agents" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
            <Agents showAlert={showAlert} plugins={plugins} />
          </div>
        )}

        {plugins?.coaching?.enabled !== false && (
          <div style={{ display: activeTab === "coach" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
            <CoachStudio showAlert={showAlert} />
          </div>
        )}

        <div style={{ display: activeTab === "code" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <CodeAgent showAlert={showAlert} setActiveTab={setActiveTab} workFolder={workFolder} onWorkFolderChange={setWorkFolder} />
        </div>

        {plugins?.studioControl?.enabled !== false && (
          <div style={{ display: activeTab === "control" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
            <ControlCenter showAlert={showAlert} onOpenWizard={() => setSetupOpen(true)} />
          </div>
        )}

        <div style={{ display: activeTab === "agent-studio" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <AgentStudio showAlert={showAlert} />
        </div>

        <div style={{ display: activeTab === "settings" ? "flex" : "none", flex: 1, flexDirection: "column", overflow: "hidden" }}>
          <Settings
            constraints={constraints}
            setConstraints={setConstraints}
            activeModel={activeModel}
            specs={specs}
            backendOptions={backendOptions}
            setBackendOptions={setBackendOptions}
            serverRunning={serverRunning}
            setServerRunning={setServerRunning}
            setActiveModel={setActiveModel}
            showAlert={showAlert}
            showConfirm={showConfirm}
            textSettings={textSettings}
            setTextSettings={setTextSettings}
            speechSettings={speechSettings}
            setSpeechSettings={setSpeechSettings}
            ttsSettings={ttsSettings}
            setTtsSettings={setTtsSettings}
            health={health}
            cleanupItems={cleanupItems}
            isReadinessBusy={isReadinessBusy}
            refreshReadiness={refreshReadiness}
            copyDiagnostics={copyDiagnostics}
            cleanupSafeItems={cleanupSafeItems}
            diagnosticsCopied={diagnosticsCopied}
            theme={theme}
            setTheme={setTheme}
            fontSize={fontSize}
            setFontSize={setFontSize}
            reduceMotion={reduceMotion}
            setReduceMotion={setReduceMotion}
            preferredModel={preferredModel}
            setPreferredModel={setPreferredModel}
            workFolder={workFolder}
            setWorkFolder={setWorkFolder}
            language={language}
          />
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={paletteVisibleItems}
      />

      <ShortcutsSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <GettingStartedGuide open={guideOpen} onClose={closeGuide} onOpenModels={openModelsFromGuide} />

      <FirstLaunchCheck
        open={firstLaunchOpen}
        language={language}
        onClose={() => {
          setFirstLaunchOpen(false);
          try { localStorage.setItem("studio.firstLaunch.seen", "1"); } catch (_) {}
        }}
      />

      {uiSettingsReady && !firstStepsDismissed && !firstLaunchOpen && !mobileNavOpen && (
        <FirstSteps
          onDismiss={dismissFirstSteps}
          onOpenModels={() => { dismissFirstSteps(); setActiveTab("models"); }}
          onOpenChat={() => { dismissFirstSteps(); setActiveTab("chat"); }}
        />
      )}

      <SetupWizard open={setupOpen} onClose={closeSetup} showAlert={showAlert} />

      {plugins?.jarvisMode?.enabled !== false && (
        <>
          <JarvisPanel
            open={jarvisOpen}
            onClose={() => setJarvisOpen(false)}
            onNavigate={(tab) => { if (tab) setActiveTab(tab); }}
            onOpenSetup={() => setSetupOpen(true)}
          />
          <JarvisFab open={jarvisOpen} onClick={() => setJarvisOpen((value) => !value)} />
        </>
      )}

      {dialog && (
        <div
          className="app-dialog-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeDialog(dialog.type === "confirm" ? false : true);
            }
          }}
        >
          <div
            className="app-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-dialog-title"
            ref={dialogRef}
            tabIndex={-1}
          >
            <h3 id="app-dialog-title" className="app-dialog-title">{dialog.title}</h3>
            <p className="app-dialog-message">{dialog.message}</p>
            <div className="app-dialog-actions">
              {dialog.type === "confirm" && (
                <button className="m3-btn m3-btn-outlined" onClick={() => closeDialog(false)}>
                  {dialog.cancelLabel}
                </button>
              )}
              <button
                className={`m3-btn ${dialog.danger ? "m3-btn-error" : "m3-btn-filled"}`}
                onClick={() => closeDialog(true)}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
