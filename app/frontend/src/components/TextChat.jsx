/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bot, LoaderCircle, Send, Trash2, Square, History, Search, Paperclip, FileText, AlertTriangle, X, ChevronDown, ChevronUp, Globe2, Plus, Mic, Volume2, Copy, Check, Download, Upload, Cloud, SlidersHorizontal, BookOpen, RotateCcw, Pencil, BarChart3, Clock, Columns2, Reply, FolderOpen, Save } from "lucide-react";
import { tr, useLanguage } from "../i18n";
import {
  chatWithLlm,
  getDownloadProgress,
  getLlmStatus,
  listLlmModels,
  startChatJob,
  waitForChatJob,
  cancelChatJob,
  getChatJobForConversation,
  streamCloudChat,
  startLlm,
  stopLlm,
  testCloudConnection,
  extractPdfText,
  downloadLlmModel,
  getGenerationMemoryCheck,
  exportLlmConversation,
  exportAllLlmConversations,
  exportAllLlmConversationsMarkdown,
  summarizeLlmContext,
} from "../services/api";
import ChatStart from "./ChatStart";
import ConversationPanel from "./ConversationPanel";
import GuidedModels from "./GuidedModels";
import ModelCompareDialog from "./ModelCompareDialog";
import { buildStreamingStats, finalizeGenerationStats, formatDurationMs, formatGenerationTime, validFirstTokenMs } from "../utils/generationMetrics.mjs";
import { buildConversationClipboard, buildConversationHtml, conversationFilename } from "../utils/chatExport.mjs";
import { listSavedComparisons, removeSavedComparison, saveSavedComparison } from "../utils/savedComparisons.mjs";
import {
  effectiveExportInstruction,
  readExportImportInstruction,
  withExportInstruction,
} from "../utils/exportImportInstruction.mjs";
import { CHAT_STORE_KEY, LEGACY_CHAT_KEY, saveChatStore, upsertConversation } from "../utils/chatStore.mjs";
import { copyText } from "../utils/clipboard.mjs";
import { composerClearVisible, composerEscapeAction } from "../utils/composerInput.mjs";
import { readChatDraft, saveChatDraft, clearChatDraft } from "../utils/chatDraft.mjs";
import { trapFocus } from "../utils/focusTrap.mjs";
import { focusMenuItem, handleMenuNavigation, menuOpenIndex } from "../utils/menuKeys.mjs";
import { conversationStats } from "../utils/conversationStats.mjs";
import { messageWindowStart } from "../utils/conversationSearch.mjs";
import { buildReplyContext, buildReplyPromptContext } from "../utils/conversationReply.mjs";
import { isProfileSwitchPending } from "../utils/profileStorage.mjs";
import {
  ATTACHMENT_LIMITS,
  attachmentValidationError,
  buildAttachmentContext,
  buildAttachmentMetadata,
  estimateDraftTokens,
  estimateTokens as estimateTextTokens,
  formatAttachmentBytes,
  isPdfFile,
  isSupportedTextFile,
  truncateForContext,
} from "../utils/chatAttachments.mjs";
import {
  buildChatRequestMessages,
  CHAT_SETTINGS_DEFAULTS,
  CHAT_SETTINGS_LIMITS,
  isDefaultChatSettings,
  resolveSystemPrompt,
  sanitizeChatSettings,
  resolveChatModel,
} from "../utils/chatSettings.mjs";
import {
  addPrompt,
  buildPromptLibraryExport,
  findPrompt,
  loadPromptLibrary,
  mergePromptLibraries,
  parsePromptLibraryImport,
  removePrompt,
  renamePrompt,
  savePromptLibrary,
} from "../utils/promptLibrary.mjs";

import { answerSnapshot, canEditMessage, editPlan, regenerationPlan, regenerationVersions, keepAnswerVersion, generationStatusText, interruptedPlan, editRevision, restoreRevisionPlan, withoutStreamingTail, isServerStoppedError } from "../utils/chatActions.mjs";
import { GENERATION_PRESETS, activePresetId, applyGenerationPreset, presetPreview } from "../utils/generationPresets.mjs";
import {
  earlierWindowStart,
  hiddenMessageCount,
  initialWindowStart,
  windowMessages,
} from "../utils/messageWindow.mjs";

const processMessageContent = (rawText, apiReasoning = "", enableThinking = true) => {
  if (typeof rawText !== "string") {
    return { content: rawText, reasoning: apiReasoning || "" };
  }

  const cleanReasoningControlTags = (value) => String(value || "")
    .replace(/<\|channel\|>thought/g, "")
    .replace(/<\|channel\|>model/g, "")
    .replace(/<\|turn\|>model/g, "")
    .replace(/<\|im_start\|>model/g, "")
    .replace(/<\|think\|>|<\|thought\|>|<thinking>|<thought>/g, "")
    .replace(/<\|\/think\|>|<\|\/thought\|>|<\/thinking>|<\/thought>/g, "")
    .trim();

  const startTags = ["<|channel|>thought", "<|think|>", "<|thought|>", "<thinking>", "<thought>"];
  const endTags = ["<|channel|>model", "<|turn>model", "<|im_start|>model", "</thinking>", "</thought>", "<|/think|>", "<|/thought|>"];

  if (!enableThinking) {
    return { content: cleanReasoningControlTags(rawText), reasoning: "" };
  }

  let startIdx = -1;
  let matchedStartTag = "";

  for (const tag of startTags) {
    const idx = rawText.indexOf(tag);
    if (idx !== -1 && (startIdx === -1 || idx < startIdx)) {
      startIdx = idx;
      matchedStartTag = tag;
    }
  }

  if (startIdx === -1) {
    return { content: cleanReasoningControlTags(rawText), reasoning: "" };
  }

  let endIdx = -1;
  for (const tag of endTags) {
    const idx = rawText.indexOf(tag, startIdx + matchedStartTag.length);
    if (idx !== -1 && (endIdx === -1 || idx < endIdx)) {
      endIdx = idx;
    }
  }

  if (endIdx === -1) {
    const rawReasoning = rawText.substring(startIdx + matchedStartTag.length);
    return { content: "", reasoning: cleanReasoningControlTags(rawReasoning) };
  }

  const rawReasoning = rawText.substring(startIdx + matchedStartTag.length, endIdx);
  const rawContent = rawText.substring(endIdx);

  return {
    content: cleanReasoningControlTags(rawContent),
    reasoning: cleanReasoningControlTags(rawReasoning)
  };
};

function ChatThinkingSection({ reasoning, timeElapsed, isComplete }) {
  const [isExpanded, setIsExpanded] = useState(true);

  const formattedTime = timeElapsed > 0 
    ? ` (${timeElapsed.toFixed(timeElapsed < 10 ? 1 : 0)}s)`
    : "";

  return (
    <div className="chat-thinking-container">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="chat-thinking-header"
      >
        <span className="chat-thinking-title">
          {isComplete ? `Thought process${formattedTime}` : `Thinking...${formattedTime}`}
        </span>
        <ChevronDown
          size={14}
          style={{
            transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.2s ease",
          }}
        />
      </button>
      {isExpanded && (
        <div className="chat-thinking-content">
          {reasoning}
        </div>
      )}
    </div>
  );
}

function AttachmentBadges({ attachments }) {
  const items = Array.isArray(attachments) ? attachments : [];
  if (items.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "6px" }}>
      {items.map((attachment, index) => (
        <span
          key={`${attachment.name}-${index}`}
          title={`${attachment.name}${attachment.pages ? ` · ${attachment.pages} pages` : ""}${attachment.truncated ? " · truncated" : ""}`}
          style={{
            display: "inline-flex", alignItems: "center", gap: "5px", maxWidth: "100%",
            padding: "4px 8px", borderRadius: "6px", fontSize: "0.73rem",
            background: "var(--md-sys-color-surface-variant)",
            border: "1px solid var(--border-color)",
            color: "var(--md-sys-color-on-surface-variant)",
          }}
        >
          {attachment.type === "image" ? <span>🖼️</span> : <FileText size={12} style={{ flexShrink: 0 }} />}
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{attachment.name}</span>
          <span style={{ opacity: 0.65, flexShrink: 0 }}>{formatAttachmentBytes(attachment.sizeBytes)}</span>
          {attachment.pages ? <span style={{ opacity: 0.65, flexShrink: 0 }}>{attachment.pages}p</span> : null}
          {attachment.truncated ? (
            <span style={{ color: "var(--md-sys-color-error)", fontWeight: 700, flexShrink: 0 }}>truncated</span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

const messageContainsImage = (message) => (
  Array.isArray(message?.content) &&
  message.content.some((item) => item?.type === "image_url" && item?.image_url?.url)
);

/** Small Clipboard button under a message. The label confirms the copy. */
function CopyMessageButton({ text, onError }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copy = async () => {
    const value = String(text || "");
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        // Older browsers and plain-HTTP LAN pages have no async clipboard.
        const area = document.createElement("textarea");
        area.value = value;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        if (!ok) throw new Error("The browser refused the copy command.");
      }
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch (err) {
      onError?.(err);
    }
  };

  return (
    <button
      type="button"
      className="chat-copy-btn"
      onClick={copy}
      title={copied ? "Copied" : "Copy this message"}
      aria-label={copied ? "Copied" : "Copy this message"}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

const DEFAULT_CLOUD = {
  provider: "openai",
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
};

function savedComparisonDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
}

function readCloudConfig() {
  try {
    const raw = sessionStorage.getItem("studio.cloud.config");
    return raw ? { ...DEFAULT_CLOUD, ...JSON.parse(raw) } : DEFAULT_CLOUD;
  } catch (_) {
    return DEFAULT_CLOUD;
  }
}

function TextChat({ 
  specs, 
  showAlert, 
  showConfirm, 
  textSettings, 
  setTextSettings, 
  setActiveModel, 
  setServerRunning,
  conversations,
  setConversations,
  activeConversationId,
  setActiveConversationId,
  saveConversationState,
  saveError = null,
  onRetrySave = null,
  onDismissSaveError = null,
  onRenameConversation,
  onPinConversation,
  onArchiveConversation,
  onTagConversation,
  onDeleteConversation,
  onClearConversations,
  setIsLlmLoaded,
  onNavigate,
  searchSignal = 0,
  newChatSignal = 0,
  exportSignal = 0,
  preferredModel = "",
  onPreferredModelChange = null,
  plugins = null
}) {
  // Subscribes to the interface language, so these labels switch instantly.
  useLanguage();
  const pluginGate = (key) => (plugins ? plugins[key]?.enabled !== false : true);

  const [models, setModels] = useState([]);
  const [status, setStatus] = useState({ ready: false, running: false, settings: {} });
  const [selectedModel, setSelectedModel] = useState(() => {
    if (preferredModel) return preferredModel;
    try { return localStorage.getItem("selectedLlmModel") || ""; } catch (_) { return ""; }
  });
  const [cloud, setCloud] = useState(readCloudConfig);
  const [cloudKey, setCloudKey] = useState(() => {
    try { return sessionStorage.getItem("studio.cloud.key") || ""; } catch (_) { return ""; }
  });
  const [cloudKeyRemoved, setCloudKeyRemoved] = useState(() => {
    try { return sessionStorage.getItem("studio.cloud.keyRemoved") === "1"; } catch (_) { return false; }
  });
  const [cloudActive, setCloudActive] = useState(() => {
    try {
      return sessionStorage.getItem("studio.cloud.active") === "1"
        && Boolean(sessionStorage.getItem("studio.cloud.key"));
    } catch (_) {
      return false;
    }
  });
  const [messages, setMessages] = useState([]);
  const [visibleStart, setVisibleStart] = useState(0);
  const pendingScrollRef = useRef(null);
  const snapToBottomRef = useRef(false);
  const [input, setInput] = useState(() => readChatDraft());
  const [isBusy, setIsBusy] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null);

  // 1.98.0 — keep the unsent text across reloads. Editing an old message must
  // not replace the saved draft with that old message.
  useEffect(() => {
    if (editingIndex !== null) return;
    if (input) saveChatDraft(input);
    else clearChatDraft();
  }, [input, editingIndex]);
  const [generationElapsed, setGenerationElapsed] = useState(0);
  const [showConversationPanel, setShowConversationPanel] = useState(false);
  const [guidedOpen, setGuidedOpen] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef(null);
  const exportTriggerRef = useRef(null);
  const exportMenuListRef = useRef(null);
  const exportFocusKeyRef = useRef("ArrowDown");
  const [showStats, setShowStats] = useState(false);
  const statsRef = useRef(null);
  const statsButtonRef = useRef(null);
  const statsPopoverRef = useRef(null);
  useEffect(() => {
    const onPointerDown = (event) => {
      if (statsRef.current && !statsRef.current.contains(event.target)) setShowStats(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);
  // 1.93.0 — the statistics popover is a small dialog: focus moves into it
  // when it opens and Tab stays inside until it closes.
  useEffect(() => {
    if (!showStats) return undefined;
    const timer = setTimeout(() => {
      try { statsPopoverRef.current?.focus(); } catch (_) {}
    }, 0);
    const onKeyDown = (event) => {
      if (event.key === "Tab") trapFocus(event, statsPopoverRef.current);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [showStats]);
  const [jumpTarget, setJumpTarget] = useState(null);
  const [replyContext, setReplyContext] = useState(null);
  const messageRefs = useRef([]);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [webTimeFilter, setWebTimeFilter] = useState("any");
  const [listening, setListening] = useState(false);
  const [speechLang, setSpeechLang] = useState("en-US");
  const [voiceReply, setVoiceReply] = useState(() => localStorage.getItem("voiceReply") === "1");
  const recognitionRef = useRef(null);
  const [loadingModel, setLoadingModel] = useState(null);
  const [tokenUsage, setTokenUsage] = useState({
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0
  });
  const [summarizingContext, setSummarizingContext] = useState(false);
  const [contextNotice, setContextNotice] = useState("");
  const [contextSummaryBaseline, setContextSummaryBaseline] = useState(null);

  useEffect(() => {
    if (setIsLlmLoaded) {
      setIsLlmLoaded(status.ready ? (status.settings?.model || true) : cloudActive ? `Cloud: ${cloud.model || "API"}` : false);
    }
  }, [status.ready, status.settings?.model, cloudActive, cloud.model, setIsLlmLoaded]);

  useEffect(() => {
    try { sessionStorage.setItem("studio.cloud.config", JSON.stringify(cloud)); } catch (_) {}
  }, [cloud]);

  useEffect(() => {
    try {
      if (cloudKey) sessionStorage.setItem("studio.cloud.key", cloudKey);
      else sessionStorage.removeItem("studio.cloud.key");
    } catch (_) {}
  }, [cloudKey]);

  useEffect(() => {
    try {
      if (cloudKeyRemoved) sessionStorage.setItem("studio.cloud.keyRemoved", "1");
      else sessionStorage.removeItem("studio.cloud.keyRemoved");
    } catch (_) {}
  }, [cloudKeyRemoved]);

  const handleCloudKeyChange = (value) => {
    setCloudKey(value);
    if (String(value || "").trim()) setCloudKeyRemoved(false);
  };

  const removeCloudKey = () => {
    setCloudKey("");
    setCloudActive(false);
    setCloudKeyRemoved(true);
  };

  useEffect(() => {
    try { sessionStorage.setItem("studio.cloud.active", cloudActive ? "1" : "0"); } catch (_) {}
  }, [cloudActive]);

  const [showModelMenu, setShowModelMenu] = useState(false);
  const modelMenuRef = useRef(null);
  const modelTriggerRef = useRef(null);
  const modelMenuListRef = useRef(null);
  const modelFocusKeyRef = useRef("ArrowDown");

  // 1.91.0 — opening the model menu moves focus on the chosen model (or the
  // first one); ArrowUp opens on the last model.
  useEffect(() => {
    if (!showModelMenu) return undefined;
    const timer = setTimeout(() => {
      const menu = modelMenuListRef.current;
      if (!menu) return;
      focusMenuItem(menu, menuOpenIndex(menu, modelFocusKeyRef.current));
      modelFocusKeyRef.current = "ArrowDown";
    }, 0);
    return () => clearTimeout(timer);
  }, [showModelMenu]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (modelMenuRef.current && !modelMenuRef.current.contains(event.target)) {
        setShowModelMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      // Stop any active speech recognition on unmount.
      try { recognitionRef.current?.stop(); } catch (_) {}
    };
  }, []);

  const estimateTokens = (text) => {
    const value = String(text || "").trim();
    if (!value) return 0;
    const wordCount = value.split(/\s+/).filter(Boolean).length;
    return Math.max(wordCount, Math.ceil(value.length / 4));
  };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  const getAutoMaxResponseTokens = (promptTokens, thinkingEnabled) => {
    const contextLimit = Number(status.settings?.contextSize || textSettings?.contextSize || 4096);
    const safetyBuffer = thinkingEnabled ? 768 : 512;
    const preferredMinimum = thinkingEnabled ? 512 : 256;
    const available = contextLimit - promptTokens - safetyBuffer;
    if (available <= 0) return 64;
    return clamp(available, Math.min(preferredMinimum, available), 4096);
  };

  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const completedDownloadRef = useRef("");
  const loadingModelRef = useRef(null);
  const chatMessagesRef = useRef(null);
  const prevMessagesLengthRef = useRef(0);
  const followGenerationRef = useRef(false);
  const abortControllerRef = useRef(null);
  const activeJobRef = useRef(null);
  const resumeJobCheckedRef = useRef(new Set());
  // A recovered job is newer than the browser copy. Keep its text while the
  // conversation list catches up, so hydration cannot put the stopped tail back.
  const recoveredJobRef = useRef({ id: "", content: "" });
  const modelChangeSeqRef = useRef(0);
  const modelsFolderWasUnavailableRef = useRef(false);
  // rAF batching: accumulate token updates and flush once per frame
  const tokenBufferRef = useRef(null);
  const rafRef = useRef(null);
  // Debounced stats: only update stats pill every 250ms
  const statsDebounceRef = useRef(null);

  const [attachments, setAttachments] = useState([]);
  const [attachmentReading, setAttachmentReading] = useState(false);
  const fileInputRef = useRef(null);
  const promptImportRef = useRef(null);
  const [chatSettings, setChatSettings] = useState(CHAT_SETTINGS_DEFAULTS);
  const chatSettingsRef = useRef(CHAT_SETTINGS_DEFAULTS);
  const [settingsConflict, setSettingsConflict] = useState(null);
  const settingsConflictRef = useRef(null);
  const settingsConversationRef = useRef(null);
  const [showChatSettings, setShowChatSettings] = useState(false);
  const [compareState, setCompareState] = useState(null);
  const [answerSavedList, setAnswerSavedList] = useState([]);
  const [answerSavedNotice, setAnswerSavedNotice] = useState("");
  const [showModelCompare, setShowModelCompare] = useState(false);
  const [promptLibrary, setPromptLibrary] = useState(() => loadPromptLibrary());
  const [selectedPromptId, setSelectedPromptId] = useState("");
  const [promptName, setPromptName] = useState("");

  const attachmentDraft = useMemo(() => buildAttachmentContext(attachments), [attachments]);
  const draftMessageTokens = useMemo(
    () => estimateTextTokens(input) + estimateTextTokens(attachmentDraft.text) + (attachments.length > 0 ? 8 : 0),
    [input, attachmentDraft.text, attachments.length]
  );
  const draftTotalTokens = useMemo(
    () => estimateDraftTokens({
      draft: input,
      messages,
      attachmentContext: attachmentDraft.text,
      systemPrompt: resolveSystemPrompt(chatSettings, textSettings?.systemPrompt),
    }),
    [input, messages, attachmentDraft.text, textSettings?.systemPrompt, chatSettings.systemPrompt]
  );
  const modelContextLimit = Number(status.settings?.contextSize || textSettings?.contextSize || 4096);
  const draftOverContext = draftTotalTokens > modelContextLimit;
  const contextNearlyFull = draftTotalTokens >= modelContextLimit * 0.8;
  const justSummarized = Boolean(messages[0]?.summary) && !input.trim() && attachments.length === 0;
  const conversationModel = resolveChatModel({ chatSettings, status, selectedModel, cloudActive, cloud });
  const currentPresetId = activePresetId(chatSettings);

  const handleSummarizeContext = async () => {
    if (summarizingContext || isBusy || !activeConversationId || !status.ready) return;
    setSummarizingContext(true);
    setContextNotice("");
    try {
      const result = await summarizeLlmContext({
        messages,
        systemPrompt: resolveSystemPrompt(chatSettings, textSettings?.systemPrompt),
        contextSize: modelContextLimit,
      });
      if (!result.ok) {
        showAlert({ title: tr("Summary failed"), message: result.error || tr("The conversation was not changed."), danger: true });
        return;
      }
      setMessages(result.messages);
      saveChatState(activeConversationId, result.messages, conversationModel);
      setVisibleStart(0);
      setTokenUsage({ prompt_tokens: result.estimatedAfter || 0, completion_tokens: 0, total_tokens: result.estimatedAfter || 0 });
      setContextSummaryBaseline({ id: activeConversationId, tokens: Number(result.estimatedAfter) || 0 });
      setContextNotice(`${result.summarizedCount} ${result.summarizedCount === 1 ? tr("older message summarized") : tr("older messages summarized")}. ${tr("The summary stays in this conversation.")}`);
    } catch (err) {
      showAlert({ title: tr("Summary failed"), message: err.message || String(err), danger: true });
    } finally {
      setSummarizingContext(false);
    }
  };

  useEffect(() => {
    chatSettingsRef.current = chatSettings;
  }, [chatSettings]);

  const saveChatState = (id, msgs, modelName, newTitle = null) => (
    saveConversationState(
      id,
      msgs,
      modelName,
      newTitle,
      settingsConflictRef.current?.chatSettings || chatSettingsRef.current,
    )
  );

  const applyChatSettings = (patch, { persist = true } = {}) => {
    const next = sanitizeChatSettings({ ...chatSettingsRef.current, ...patch });
    chatSettingsRef.current = next;
    setChatSettings(next);
    if (persist && activeConversationId && !settingsConflictRef.current) {
      const savedModel = cloudActive
        ? `cloud:${cloud.model || ""}`
        : (next.model || status.settings?.model || selectedModel || "");
      saveConversationState(activeConversationId, messages, savedModel, null, next);
    }
    return next;
  };

  const resolveSettingsConflict = (keepMine) => {
    const conflict = settingsConflictRef.current;
    settingsConflictRef.current = null;
    setSettingsConflict(null);
    if (!conflict) return;
    if (keepMine) {
      if (activeConversationId) {
        saveConversationState(activeConversationId, messages, conversationModel, null, chatSettingsRef.current);
      }
      return;
    }
    const incoming = sanitizeChatSettings(conflict.chatSettings);
    chatSettingsRef.current = incoming;
    setChatSettings(incoming);
  };
  const supportsVision = Boolean(status.ready && status.settings?.supportsVision);
  const supportsThinking = Boolean(status.ready && status.settings?.supportsThinking);
  const deepThinkEnabled = status.ready
    ? status.settings?.enableThinking === true
    : textSettings?.enableThinking === true;
  const visionStatus = status.settings?.visionStatus || "Image input requires a matching mmproj projector file.";

  // The answer as the screen shows it: thinking tags stripped, attachments noted.
  const messageText = useCallback((message) => {
    if (Array.isArray(message?.content)) {
      return message.content
        .map((item) => {
          if (item?.type === "text") return item.text || "";
          if (item?.type === "image_url") return "[Attached image]";
          return "";
        })
        .filter(Boolean)
        .join("\n\n")
        .trim();
    }
    const processed = processMessageContent(message?.content || "", message?.reasoning || "", deepThinkEnabled);
    return (processed.content || message?.error || "").trim();
  }, [deepThinkEnabled]);

  const resizeComposerInput = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const maxHeight = 104;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
  }, []);

  useLayoutEffect(() => {
    resizeComposerInput();
  }, [input, resizeComposerInput]);

  const isImage = (file) => {
    return /\.(jpe?g|png|webp)$/i.test(file.name) || file.type.startsWith("image/");
  };

  const optimizeImageForVision = (file, maxSide = 1024, quality = 0.92) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const originalDataUrl = reader.result;
      const img = new Image();
      img.onerror = () => reject(new Error(`Could not decode ${file.name}`));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const sendDataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({
          previewDataUrl: originalDataUrl,
          sendDataUrl,
          originalWidth: img.width,
          originalHeight: img.height,
          width,
          height,
        });
      };
      img.src = originalDataUrl;
    };
    reader.readAsDataURL(file);
  });

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setAttachmentReading(true);
    let working = [...attachments];
    const errors = [];
    const totalBytes = () => working.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);

    for (const file of files) {
      try {
        if (isImage(file)) {
          if (!supportsVision) {
            errors.push(`"${file.name}" is an image. Load a vision model (GGUF + mmproj) to attach images. Text and PDF files work with any text model.`);
            continue;
          }
          if (working.length >= ATTACHMENT_LIMITS.maxFiles) {
            errors.push(`You can attach ${ATTACHMENT_LIMITS.maxFiles} files per message. Remove one first.`);
            continue;
          }
          if (file.size > ATTACHMENT_LIMITS.maxFileBytes) {
            errors.push(`"${file.name}" is ${formatAttachmentBytes(file.size)}. The limit is ${formatAttachmentBytes(ATTACHMENT_LIMITS.maxFileBytes)} per file.`);
            continue;
          }
          if (totalBytes() + file.size > ATTACHMENT_LIMITS.maxTotalBytes) {
            errors.push(`"${file.name}" would exceed the ${formatAttachmentBytes(ATTACHMENT_LIMITS.maxTotalBytes)} total limit.`);
            continue;
          }
          const image = await optimizeImageForVision(file);
          working = [...working, {
            id: Math.random().toString(36).substring(7),
            type: "image",
            name: file.name,
            mime: file.type || "image/*",
            sizeBytes: file.size,
            dataUrl: image.previewDataUrl,
            sendDataUrl: image.sendDataUrl,
            width: image.width,
            height: image.height,
            originalWidth: image.originalWidth,
            originalHeight: image.originalHeight,
          }];
          continue;
        }

        const validation = attachmentValidationError(file, working);
        if (validation) {
          errors.push(validation);
          continue;
        }

        if (isPdfFile(file.name, file.type)) {
          const result = await extractPdfText(file);
          if (!result?.hasText) {
            errors.push(`"${file.name}": ${result?.reason || "This PDF has no extractable text. It may be a scan or an image-only PDF."}`);
            continue;
          }
          const cut = truncateForContext(result.text);
          working = [...working, {
            id: Math.random().toString(36).substring(7),
            type: "document",
            source: "pdf",
            name: file.name,
            mime: "application/pdf",
            sizeBytes: file.size,
            pages: Number(result.pages) || 0,
            content: cut.text,
            truncated: cut.truncated,
            originalChars: cut.originalChars,
          }];
          continue;
        }

        if (isSupportedTextFile(file.name, file.type)) {
          const raw = await file.text();
          if (raw.includes("\u0000")) {
            errors.push(`"${file.name}" looks like a binary file. Add a text or code file instead.`);
            continue;
          }
          const cut = truncateForContext(raw);
          working = [...working, {
            id: Math.random().toString(36).substring(7),
            type: "document",
            source: "text",
            name: file.name,
            mime: file.type || "text/plain",
            sizeBytes: file.size,
            content: cut.text,
            truncated: cut.truncated,
            originalChars: cut.originalChars,
          }];
          continue;
        }

        errors.push(`"${file.name}" is not supported. Add a text/code file (.txt, .md, .json, .csv, .py, .js, .c, .sh, …) or a PDF.`);
      } catch (err) {
        errors.push(`"${file.name}": ${err.message || String(err)}`);
      }
    }

    setAttachments(working);
    setAttachmentReading(false);
    if (errors.length > 0) {
      showAlert({
        title: errors.length === 1 ? "File Not Added" : "Some Files Were Not Added",
        message: errors.join("\n\n"),
        danger: true,
      });
    }
  };

  useEffect(() => {
    loadingModelRef.current = loadingModel;
  }, [loadingModel]);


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

  const handleThinkingToggle = async () => {
    const enabled = !deepThinkEnabled;
    const nextSettings = { ...textSettings, enableThinking: enabled };

    if (!status.ready || !status.settings?.model) {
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

    setIsBusy(true);
    try {
      setTextSettings(nextSettings);
      await stopLlm();
      const result = await startLlm(status.settings.model, buildTextStartOptions(nextSettings));
      setStatus({ ...status, ...result, ready: true, running: true, settings: result.settings });
    } catch (err) {
      showAlert({ title: "Text Model Reload Failed", message: err.message || String(err), danger: true });
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    if (!supportsVision) {
      setAttachments((current) => current.filter((attachment) => attachment.type !== "image"));
    }
  }, [supportsVision]);

  // Load conversation messages when activeConversationId changes
  useEffect(() => {
    if (isBusy) return;
    if (activeConversationId) {
      const conv = conversations.find(c => c.id === activeConversationId);
      if (conv) {
        const recovered = recoveredJobRef.current;
        const recoveredLast = conv.messages[conv.messages.length - 1];
        const convHasRecovered = recovered.id === activeConversationId
          && recovered.content
          && String(recoveredLast?.content || "").trim() === recovered.content.trim();
        if (recovered.id !== activeConversationId) recoveredJobRef.current = { id: "", content: "" };
        if (!recovered.id || convHasRecovered) {
          snapToBottomRef.current = true;
          setMessages(conv.messages);
          setVisibleStart(initialWindowStart(conv.messages.length));
          if (convHasRecovered) recoveredJobRef.current = { id: "", content: "" };
        }
        const savedSettings = sanitizeChatSettings(conv.chatSettings);
        if (settingsConversationRef.current !== activeConversationId) {
          settingsConversationRef.current = activeConversationId;
          settingsConflictRef.current = null;
          setSettingsConflict(null);
        }
        chatSettingsRef.current = savedSettings;
        setChatSettings(savedSettings);
        const preferredModel = savedSettings.model || conv.model;
        if (preferredModel && models.some(m => m.filename === preferredModel)) {
          setSelectedModel(preferredModel);
        }
        const total = conv.messages.reduce((sum, m) => {
          const text = Array.isArray(m.content)
            ? m.content.map(c => c.text || "").join(" ")
            : (m.content || "");
          return sum + estimateTokens(text) + estimateTokens(m.reasoning || "");
        }, 0);
        setTokenUsage({
          prompt_tokens: Math.round(total * 0.7),
          completion_tokens: Math.round(total * 0.3),
          total_tokens: total
        });
      }
    } else {
      snapToBottomRef.current = true;
      setMessages([]);
      setVisibleStart(0);
      chatSettingsRef.current = CHAT_SETTINGS_DEFAULTS;
      setChatSettings(CHAT_SETTINGS_DEFAULTS);
      settingsConversationRef.current = null;
      settingsConflictRef.current = null;
      setSettingsConflict(null);
      setTokenUsage({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
    }
  }, [activeConversationId, conversations, models, isBusy]);

  // A reply context belongs to one conversation only.
  useEffect(() => {
    if (replyContext && replyContext.conversationId !== activeConversationId) setReplyContext(null);
  }, [activeConversationId, replyContext]);

  // A search result opens the conversation at the message that matched.
  useEffect(() => {
    if (!jumpTarget || jumpTarget.id !== activeConversationId) return undefined;
    const targetStart = messageWindowStart(jumpTarget.messageIndex, visibleStart, 5);
    if (targetStart !== visibleStart) {
      setVisibleStart(targetStart);
      return undefined;
    }
    const node = messageRefs.current[jumpTarget.messageIndex];
    if (!node) return undefined;
    const move = setTimeout(() => {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
      node.classList.add("chat-message-jump");
    }, 80);
    const clear = setTimeout(() => {
      node.classList.remove("chat-message-jump");
      setJumpTarget(null);
    }, 3000);
    return () => {
      clearTimeout(move);
      clearTimeout(clear);
    };
  }, [jumpTarget, activeConversationId, messages.length, visibleStart]);

  // A job started before the tab closed keeps running on the server. On
  // return, show what the server already has and follow it to the end.
  useEffect(() => {
    if (!activeConversationId || isBusy) return undefined;
    if (resumeJobCheckedRef.current.has(activeConversationId)) return undefined;
    resumeJobCheckedRef.current.add(activeConversationId);
    let cancelled = false;

    (async () => {
      let job;
      try {
        job = await getChatJobForConversation(activeConversationId);
      } catch (_) {
        return;
      }
      if (cancelled || !job || !["starting", "running", "done", "cancelled"].includes(job.status)) return;

      const convId = activeConversationId;
      const stored = conversations.find((conversation) => conversation.id === convId)?.messages || messages;
      // The closed tab wrote a stopped partial answer locally. The server job
      // is complete, so replace that tail instead of adding a second answer.
      const baseMessages = withoutStreamingTail(stored);

      if (job.status === "done") {
        const processed = processMessageContent(job.content || "", job.reasoning || "", deepThinkEnabled);
        recoveredJobRef.current = { id: convId, content: processed.content };
        const last = baseMessages[baseMessages.length - 1];
        const alreadySaved = last?.role === "assistant"
          && String(last.content || "").trim() === processed.content.trim();
        const finalMessages = alreadySaved ? baseMessages : [...baseMessages, {
          role: "assistant",
          content: processed.content,
          reasoning: processed.reasoning,
          generationStats: { ...(job.generationStats || {}), status: "complete" },
          webSources: job.webSources || [],
        }];
        setMessages(finalMessages);
        saveChatState(convId, finalMessages, conversationModel);
        return;
      }

      if (job.status === "cancelled") {
        // The answer was stopped on the server while this tab was closed.
        // Restore the frozen text with its stopped state instead of dropping it.
        const processed = processMessageContent(job.content || "", job.reasoning || "", deepThinkEnabled);
        recoveredJobRef.current = { id: convId, content: processed.content };
        const generationStats = finalizeGenerationStats({
          serverStats: { ...(job.generationStats || {}), status: "stopped" },
          fallbackTokens: job.tokens,
          fallbackFirstTokenMs: job.firstTokenMs,
          elapsedSeconds: job.generationStats?.seconds || 0,
        });
        const finalMessages = [...baseMessages, {
          role: "assistant",
          content: processed.content || "Stopped before the model sent any text.",
          reasoning: processed.reasoning,
          stopped: true,
          generationStats,
          webSources: job.webSources || [],
        }];
        setMessages(finalMessages);
        saveChatState(convId, finalMessages, conversationModel);
        return;
      }

      recoveredJobRef.current = { id: convId, content: "" };
      const controller = new AbortController();
      abortControllerRef.current = controller;
      activeJobRef.current = job.id;
      setIsBusy(true);

      const started = processMessageContent(job.content || "", job.reasoning || "", deepThinkEnabled);
      setMessages([...baseMessages, {
        role: "assistant",
        content: started.content,
        reasoning: started.reasoning,
        generationStats: { status: "streaming", tokens: job.tokens || 0, seconds: 0, resumed: true },
      }]);

      try {
        const final = await waitForChatJob(job.id, {
          signal: controller.signal,
          intervalMs: 600,
          onUpdate: (snapshot) => {
            const processed = processMessageContent(snapshot.content || "", snapshot.reasoning || "", deepThinkEnabled);
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              const stats = buildStreamingStats({
                tokens: snapshot.tokens || 0,
                firstTokenMs: snapshot.firstTokenMs ?? snapshot.generationStats?.firstTokenMs ?? null,
                elapsedSeconds: Math.max(0, (Date.now() - Number(snapshot.startedAt || Date.now())) / 1000),
                decodeSeconds: snapshot.firstTokenMs != null
                  ? Math.max(0.05, (Date.now() - Number(snapshot.startedAt || Date.now()) - Number(snapshot.firstTokenMs)) / 1000)
                  : 0,
                resumed: true,
              });
              if (last?.role === "assistant") {
                updated[updated.length - 1] = {
                  ...last,
                  content: processed.content,
                  reasoning: processed.reasoning,
                  generationStats: { ...(last.generationStats || {}), ...stats },
                };
              } else {
                updated.push({ role: "assistant", content: processed.content, reasoning: processed.reasoning, generationStats: stats });
              }
              return updated;
            });
          },
        });
        const processed = processMessageContent(final.content || "", final.reasoning || "", deepThinkEnabled);
        recoveredJobRef.current = { id: convId, content: processed.content };
        const finalMessages = [...baseMessages, {
          role: "assistant",
          content: processed.content,
          reasoning: processed.reasoning,
          generationStats: finalizeGenerationStats({
            serverStats: final.generationStats,
            fallbackTokens: final.tokens,
            fallbackFirstTokenMs: final.firstTokenMs,
            elapsedSeconds: final.generationStats?.seconds || 0,
            finishReason: final.finishReason || final.generationStats?.finishReason,
          }),
          webSources: final.webSources || [],
        }];
        setMessages(finalMessages);
        saveChatState(convId, finalMessages, conversationModel);
      } catch (err) {
        if (err.name === "AbortError") {
          // Stop was clicked while following a job after a tab reopen. Freeze
          // the partial answer as stopped and save it, like a normal send.
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last?.role === "assistant") {
              updated[updated.length - 1] = {
                ...last,
                content: String(last.content || "").trim() || "Stopped before the model sent any text.",
                stopped: true,
                generationStats: finalizeGenerationStats({
                  serverStats: {
                    ...(last.generationStats || {}),
                    status: "stopped",
                    seconds: Math.max(0.05, Number(last.generationStats?.seconds) || 0),
                  },
                  fallbackTokens: last.generationStats?.tokens,
                  fallbackFirstTokenMs: last.generationStats?.firstTokenMs,
                  elapsedSeconds: Number(last.generationStats?.seconds) || 0,
                }),
              };
              saveChatState(convId, updated, conversationModel);
            }
            return updated;
          });
        } else {
          const serverStopped = isServerStoppedError(err);
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last?.role === "assistant") {
              const stats = last.generationStats || {};
              updated[updated.length - 1] = serverStopped
                ? {
                    ...last,
                    interrupted: true,
                    interruptedAt: new Date().toISOString(),
                    generationStats: { ...stats, status: "interrupted", tokens: Number(stats.tokens) || 0 },
                  }
                : {
                    ...last,
                    streamError: err.message || String(err),
                    generationStats: { ...stats, status: "error", tokens: Number(stats.tokens) || 0 },
                  };
              saveChatState(convId, updated, conversationModel);
            }
            return updated;
          });
          showAlert?.({
            title: serverStopped ? tr("Local model stopped") : tr("Answer not finished"),
            message: serverStopped
              ? tr("The local model server stopped while it was answering. Your text is kept. Retry or continue when the server is back.")
              : (err.message || String(err)),
            danger: true,
          });
        }
      } finally {
        activeJobRef.current = null;
        abortControllerRef.current = null;
        setIsBusy(false);
      }
    })();

    return () => { cancelled = true; };
  }, [activeConversationId, isBusy]);

  // Another tab can save the same conversation. Show a warning, keep this
  // tab's unsaved settings, and never write them without an explicit choice.
  useEffect(() => {
    if (!activeConversationId) return undefined;
    const onStorage = (event) => {
      if (![CHAT_STORE_KEY, LEGACY_CHAT_KEY].includes(event.key) || !event.newValue) return;
      let data;
      try { data = JSON.parse(event.newValue); } catch (_) { return; }
      const list = Array.isArray(data) ? data : (data?.conversations || data?.chats || []);
      const conv = Array.isArray(list) ? list.find((item) => item?.id === activeConversationId) : null;
      if (!conv) return;
      const incoming = sanitizeChatSettings(conv.chatSettings);
      if (JSON.stringify(incoming) === JSON.stringify(chatSettingsRef.current)) return;
      const previous = settingsConflictRef.current;
      if (previous && JSON.stringify(previous.chatSettings) === JSON.stringify(incoming)) return;
      const conflict = { chatSettings: incoming };
      settingsConflictRef.current = conflict;
      setSettingsConflict(conflict);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [activeConversationId]);

  // A closed tab must not lose the last message, even if the server write did
  // not finish. This writes the browser copy synchronously and marks a reply
  // that was still streaming as stopped.
  useEffect(() => {
    const flush = () => {
      // A profile switch is reloading the tab: the old chat must not land in
      // the new profile's browser mirror.
      if (isProfileSwitchPending()) return;
      if (!activeConversationId || messages.length === 0) return;
      const last = messages[messages.length - 1];
      const flushedMessages = last?.role === "assistant"
        && ["starting", "streaming"].includes(last.generationStats?.status)
        ? [...messages.slice(0, -1), {
            ...last,
            generationStats: { ...last.generationStats, status: "stopped" },
          }]
        : messages;
      const existing = conversations.find((conversation) => conversation.id === activeConversationId);
      const next = upsertConversation(conversations, {
        id: activeConversationId,
        title: existing?.title || "Chat Session",
        model: cloudActive ? `cloud:${cloud.model || ""}` : existing?.model || selectedModel,
        chatSettings: sanitizeChatSettings(chatSettingsRef.current),
        createdAt: existing?.createdAt,
        messages: flushedMessages,
        timestamp: Date.now(),
      });
      saveChatStore(next);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [activeConversationId, conversations, messages, selectedModel, cloudActive, cloud.model]);

  useEffect(() => {
    if (!showExportMenu) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!exportMenuRef.current?.contains(event.target)) setShowExportMenu(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    // 1.91.0 — the keyboard enters the export menu on its first item.
    const timer = setTimeout(() => {
      const menu = exportMenuListRef.current;
      if (!menu) return;
      focusMenuItem(menu, menuOpenIndex(menu, exportFocusKeyRef.current));
      exportFocusKeyRef.current = "ArrowDown";
    }, 0);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      clearTimeout(timer);
    };
  }, [showExportMenu]);

  const refresh = useCallback(async () => {
    const [nextModels, nextStatus] = await Promise.all([listLlmModels(), getLlmStatus()]);
    const selectableModels = nextModels.filter((model) => !model.isProjector);
    setModels(selectableModels);
    setStatus(nextStatus);
    const active = nextStatus.settings?.model;
    setSelectedModel((current) => {
      const saved = localStorage.getItem("selectedLlmModel");
      const savedExists = selectableModels.some((m) => m.filename === saved);
      return active || current || (savedExists ? saved : "") || selectableModels[0]?.filename || "";
    });
  }, []);

  useEffect(() => {
    const unavailable = status.modelsAvailable === false;
    if (unavailable) {
      modelsFolderWasUnavailableRef.current = true;
      return;
    }
    if (modelsFolderWasUnavailableRef.current) {
      // The USB key is back. Reload the list without asking the user to refresh.
      modelsFolderWasUnavailableRef.current = false;
      refresh().catch(() => {});
    }
  }, [status.modelsAvailable, refresh]);

  // A preferred model restored from app/config/ui-settings.json becomes the
  // selected choice as soon as the model list is known.
  useEffect(() => {
    if (!preferredModel || status.ready) return;
    if (models.some((model) => model.filename === preferredModel)) {
      setSelectedModel((current) => (current === preferredModel ? current : preferredModel));
    }
  }, [preferredModel, models, status.ready]);

  // The reset button clears the saved model choice. Keep a loaded model
  // active, otherwise go back to no selection until the next model pick.
  useEffect(() => {
    const onReset = () => {
      try { localStorage.removeItem("selectedLlmModel"); } catch (_) {}
      setSelectedModel(status.ready && status.settings?.model ? status.settings.model : "");
    };
    window.addEventListener("studio:settings-reset", onReset);
    return () => window.removeEventListener("studio:settings-reset", onReset);
  }, [status.ready, status.settings?.model]);

  useEffect(() => {
    refresh().catch(() => {});
    const timer = setInterval(() => {
      getLlmStatus().then((nextStatus) => {
        setStatus(nextStatus);
        // If it suddenly loaded or became ready externally, update selection and reset loading states
        if (nextStatus.ready && nextStatus.settings?.model) {
          setSelectedModel(nextStatus.settings.model);
          setLoadingModel(null);
        }
      }).catch(() => {});
      getDownloadProgress().then((state) => {
        if (state.kind === "text" && (state.active || state.error || state.progress === 100)) {
          const completionKey = `${state.filename || ""}:${state.downloadedBytes || 0}`;
          if (!state.active && !state.error && completedDownloadRef.current !== completionKey) {
            completedDownloadRef.current = completionKey;
            refresh().catch(() => {});
          }
        }
      }).catch(() => {});
    }, 1500);
    return () => clearInterval(timer);
  }, [refresh]);

  const handleStopGeneration = () => {
    if (activeJobRef.current) {
      const jobId = activeJobRef.current;
      activeJobRef.current = null;
      // Fire the stop first, with keepalive: the server freezes the text on
      // disk even if this tab closes right after the click.
      cancelChatJob(jobId).catch(() => {});
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  // The permanent engine chip can stop a generation from any tab.
  useEffect(() => {
    const onStop = () => handleStopGeneration();
    window.addEventListener("studio:stop-generation", onStop);
    return () => window.removeEventListener("studio:stop-generation", onStop);
  }, []);

  // Ctrl/Cmd+K (App sends a signal) and Ctrl/Cmd+N.
  useEffect(() => {
    if (!searchSignal) return undefined;
    setShowConversationPanel(true);
    const timer = setTimeout(() => document.querySelector(".chat-conversations-search input")?.focus(), 40);
    return () => clearTimeout(timer);
  }, [searchSignal]);

  useEffect(() => {
    if (!newChatSignal) return undefined;
    handleNewChat();
    return undefined;
  }, [newChatSignal]);

  const openConversationSearch = useCallback(() => {
    setShowConversationPanel(true);
    setTimeout(() => document.querySelector(".chat-conversations-search input")?.focus(), 60);
  }, []);

  useEffect(() => {
    // Ctrl/Cmd+K belongs to conversation search while Text Chat is visible.
    // App's global command-palette handler makes the same visibility check.
    const onKeyDown = (event) => {
      const isMod = event.metaKey || event.ctrlKey;
      if (!isMod || event.altKey || event.shiftKey || String(event.key || "").toLowerCase() !== "k") return;
      const layout = document.querySelector(".text-chat-layout");
      if (!layout || layout.offsetWidth === 0 || layout.offsetHeight === 0) return;
      if (document.querySelector(".app-dialog, .guide-panel, .jw-panel, .activity-popover, .guided-models, .first-launch-panel, .sc-modal, .coach-sheet, .gallery-lightbox")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openConversationSearch();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openConversationSearch]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector(".app-dialog, .guide-panel, .chat-conversations-panel, .jw-panel, .activity-popover, .guided-models, .first-launch-panel, .sc-modal, .coach-sheet, .gallery-lightbox")) return;
      let closed = false;
      if (compareState) { setCompareState(null); closed = true; }
      else if (showModelCompare) { setShowModelCompare(false); closed = true; }
      else if (guidedOpen) { setGuidedOpen(false); closed = true; }
      else if (showChatSettings) { setShowChatSettings(false); closed = true; }
      else if (showExportMenu) { setShowExportMenu(false); closed = true; }
      else if (showModelMenu) { setShowModelMenu(false); closed = true; }
      else if (showStats) {
        setShowStats(false);
        closed = true;
        const target = statsButtonRef.current;
        if (target && typeof target.focus === "function") {
          setTimeout(() => { try { target.focus(); } catch (_) {} }, 0);
        }
      }
      else if (editingIndex !== null) { cancelEditMessage(); closed = true; }
      else if (composerEscapeAction({ draft: input, busy: isBusy, editing: editingIndex !== null }) === "clear") { setInput(""); closed = true; }
      if (closed) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [compareState, showModelCompare, guidedOpen, showChatSettings, showExportMenu, showModelMenu, showStats, editingIndex, input, isBusy]);

  useEffect(() => {
    if (!compareState) return undefined;
    setAnswerSavedList(listSavedComparisons(null, "answers"));
  }, [compareState]);

  // The comparison dialog owns Escape and Tab, starts with focus inside it,
  // and gives focus back to the button that opened it (1.90.0).
  const compareOpen = Boolean(compareState);
  useEffect(() => {
    if (!compareOpen) return undefined;
    const opener = typeof document !== "undefined" ? document.activeElement : null;
    const onKeyDown = (event) => {
      if (event.key === "Tab") {
        trapFocus(event, document.querySelector(".chat-compare-dialog"));
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setCompareState(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    const timer = setTimeout(() => document.querySelector(".chat-compare-close")?.focus(), 40);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      clearTimeout(timer);
      // 1.92.0 — when keeping a version removes the opener, focus goes to the composer.
      setTimeout(() => {
        const target = opener && document.contains(opener) ? opener : document.querySelector(".chat-composer-textarea");
        try { target?.focus?.(); } catch (_) {}
      }, 0);
    };
  }, [compareOpen]);

  useEffect(() => {
    if (!isBusy) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // A dialog or the conversation list owns Escape while it is open.
      if (document.querySelector(".app-dialog, .guide-panel, .chat-conversations-panel, .jw-panel, .activity-popover, .guided-models, .first-launch-panel, .sc-modal, .coach-sheet, .gallery-lightbox")) return;
      if (!abortControllerRef.current) return;
      event.preventDefault();
      handleStopGeneration();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isBusy]);

  // Live timer while the model is thinking or writing. It ticks even before
  // the first token, when no message update would otherwise refresh the view.
  const lastChatMessage = messages[messages.length - 1];
  const isLiveGeneration = Boolean(
    isBusy
    && !loadingModel
    && lastChatMessage?.role === "assistant"
    && ["starting", "streaming"].includes(lastChatMessage?.generationStats?.status),
  );
  const liveTokens = Number(lastChatMessage?.generationStats?.tokens) || 0;

  useEffect(() => {
    if (!isLiveGeneration) {
      setGenerationElapsed(0);
      return undefined;
    }
    const started = performance.now();
    setGenerationElapsed(0);
    const timer = setInterval(() => {
      setGenerationElapsed((performance.now() - started) / 1000);
    }, 100);
    return () => clearInterval(timer);
  }, [isLiveGeneration]);

  const beginEditMessage = (index) => {
    if (isBusy) return;
    const plan = editPlan(messages, index);
    if (!plan) return;
    setEditingIndex(index);
    setAttachments([]);
    setInput(plan.text);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 0);
  };

  const cancelEditMessage = () => {
    setEditingIndex(null);
    setInput("");
  };

  const clearComposer = () => {
    if (isBusy) return;
    if (editingIndex !== null) cancelEditMessage();
    else setInput("");
    setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const handleContinueInterrupted = (index) => {
    if (isBusy) return;
    if (!cloudActive && !status.ready && !status.canAutoReload) {
      showAlert({ title: "No Model Loaded", message: tr("Load the text model before continuing this answer."), danger: true });
      return;
    }
    const plan = interruptedPlan(messages, index);
    if (!plan) return;
    sendMessage("", {
      baseMessages: plan.baseMessages,
      continuation: { prefix: plan.prefix },
    });
  };

  const handleRetryInterrupted = (index) => {
    if (isBusy) return;
    if (!cloudActive && !status.ready && !status.canAutoReload) {
      showAlert({ title: "No Model Loaded", message: tr("Load the text model before retrying this answer."), danger: true });
      return;
    }
    const userMessage = messages[index - 1];
    if (!canEditMessage(userMessage)) {
      handleContinueInterrupted(index);
      return;
    }
    const baseMessages = messages.slice(0, index - 1);
    const prompt = String(userMessage.content).trim();
    setEditingIndex(null);
    setInput("");
    if (cloudActive) {
      sendCloudMessage(prompt, { baseMessages });
    } else {
      sendMessage(prompt, { baseMessages, seed: Math.floor(Math.random() * 2147483647) });
    }
  };

  const restoreEditVersion = (index, revisionIndex) => {
    if (isBusy) return;
    const plan = restoreRevisionPlan(messages, index, revisionIndex);
    if (!plan) return;
    setMessages(plan.messages);
    if (activeConversationId) saveChatState(activeConversationId, plan.messages, conversationModel);
  };

  const handleRegenerate = (index) => {
    if (isBusy) return;
    if (!cloudActive && !status.ready) {
      showAlert({ title: "No Model Loaded", message: "Load a text model before regenerating an answer.", danger: true });
      return;
    }
    const plan = regenerationPlan(messages, index);
    if (!plan) return;
    const previousVersions = regenerationVersions(messages[index], {
      model: conversationModel,
      chatSettings: sanitizeChatSettings(chatSettingsRef.current),
    });
    setEditingIndex(null);
    setInput("");
    if (cloudActive) {
      sendCloudMessage(plan.prompt, { baseMessages: plan.baseMessages, previousVersions });
    } else {
      // A fresh seed makes Regenerate a new sample even when the saved seed is fixed.
      sendMessage(plan.prompt, {
        baseMessages: plan.baseMessages,
        seed: Math.floor(Math.random() * 2147483647),
        previousVersions,
      });
    }
  };

  const handleKeepComparedAnswer = ({ selected, other, question }) => {
    if (!selected?.content) return;
    const id = activeConversationId || `chat_${Date.now()}`;
    const at = new Date().toISOString();
    const next = [
      ...messages,
      { role: "user", content: question, timestamp: at },
      {
        role: "assistant",
        content: selected.content,
        model: selected.model,
        timestamp: at,
        comparison: {
          question,
          kept: selected.model,
          other: other?.model || "",
          keptTokensPerSecond: selected.tokensPerSecond,
          keptTtftMs: selected.ttftMs,
          keptTotalMs: selected.totalMs,
          keptTokens: selected.tokens || 0,
          otherTokensPerSecond: other?.tokensPerSecond || 0,
          otherTtftMs: other?.ttftMs ?? null,
          otherTotalMs: other?.totalMs || 0,
          otherTokens: other?.tokens || 0,
        },
        generationStats: {
          status: "complete",
          tokens: selected.tokens,
          tokensPerSecond: selected.tokensPerSecond,
          seconds: selected.totalMs / 1000,
          firstTokenMs: selected.ttftMs,
          compared: true,
        },
      },
    ];
    setMessages(next);
    if (!activeConversationId) setActiveConversationId?.(id);
    saveChatState(id, next, selected.model, messages.length === 0 ? String(question).slice(0, 60) : null);
    setShowModelCompare(false);
    setInput("");
  };

  const handleKeepAnswerVersion = (versionIndex) => {
    if (!compareState || compareState.saved) return;
    const plan = keepAnswerVersion(messages, compareState.index, versionIndex);
    if (!plan) return;
    setMessages(plan.messages);
    if (activeConversationId) saveChatState(activeConversationId, plan.messages, conversationModel);
    setCompareState(null);
  };

  const loadAnswerComparison = (id) => {
    if (!id) return;
    const entry = answerSavedList.find((item) => item.id === id);
    if (!entry) return;
    setAnswerSavedNotice(tr("Saved comparison loaded."));
    setCompareState({ saved: entry, savedId: entry.id });
  };

  const saveAnswerComparison = () => {
    if (!compareState || compareState.saved) return;
    const message = messages[compareState.index];
    const previous = message?.previousVersions?.[compareState.versionIndex];
    const current = message
      ? answerSnapshot(message, { model: conversationModel, chatSettings: chatSettingsRef.current })
      : null;
    if (!previous || !current) return;
    const { item, list } = saveSavedComparison({
      kind: "answers",
      columns: [
        { key: "previous", model: previous.model || "", content: previous.content || "", chatSettings: previous.chatSettings || {}, generationStats: previous.generationStats || {} },
        { key: "current", model: current.model || "", content: current.content || "", chatSettings: current.chatSettings || {}, generationStats: current.generationStats || {} },
      ],
    });
    if (!item) return;
    setAnswerSavedList(list.filter((entry) => entry.kind === "answers"));
    setAnswerSavedNotice(tr("Comparison saved."));
    setCompareState({ saved: item, savedId: item.id });
  };

  const deleteAnswerComparison = () => {
    if (!compareState?.savedId) return;
    const list = removeSavedComparison(compareState.savedId);
    setAnswerSavedList(list.filter((entry) => entry.kind === "answers"));
    if (compareState.saved) setCompareState(null);
    else setCompareState({ ...compareState, savedId: "" });
  };

  const handleSend = () => {
    const text = input.trim();
    if (!text) return;
    if (editingIndex !== null) {
      const plan = editPlan(messages, editingIndex);
      if (!plan) return;
      setEditingIndex(null);
      const revision = editRevision(messages, editingIndex);
      const editHistory = revision
        ? [...(Array.isArray(messages[editingIndex]?.editHistory) ? messages[editingIndex].editHistory : []), revision]
        : null;
      if (cloudActive) {
        sendCloudMessage(text, { baseMessages: plan.baseMessages, editHistory });
      } else if (status.ready) {
        sendMessage(text, { baseMessages: plan.baseMessages, editHistory });
      }
      return;
    }
    sendMessage();
  };

  const windowedMessages = useMemo(() => windowMessages(messages, visibleStart), [messages, visibleStart]);
  const hiddenEarlier = hiddenMessageCount(messages.length, windowedMessages.start);

  const loadEarlierMessages = useCallback(() => {
    const container = chatMessagesRef.current;
    if (!container || visibleStart <= 0) return;
    pendingScrollRef.current = { height: container.scrollHeight, top: container.scrollTop };
    setVisibleStart((start) => earlierWindowStart(start));
  }, [visibleStart]);

  useLayoutEffect(() => {
    const pending = pendingScrollRef.current;
    const container = chatMessagesRef.current;
    if (!pending || !container) return;
    pendingScrollRef.current = null;
    container.scrollTop = pending.top + (container.scrollHeight - pending.height);
  }, [visibleStart]);

  // Opening a saved conversation starts at its newest message, not at the top
  // of the 60-message window. Loading earlier pages must not trigger this.
  useLayoutEffect(() => {
    if (!snapToBottomRef.current) return;
    const container = chatMessagesRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
    snapToBottomRef.current = false;
  }, [windowedMessages.items.length, activeConversationId]);

  useEffect(() => {
    const container = chatMessagesRef.current;
    if (!container) return;

    const len = messages.length;
    const prevLen = prevMessagesLengthRef.current;
    prevMessagesLengthRef.current = len;

    const lastMessage = messages[len - 1];
    const isNewUserMessage = len > prevLen && lastMessage?.role === "user";

    if (isNewUserMessage) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    } else if (followGenerationRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "auto" });
    } else {
      const threshold = 150;
      const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight <= threshold;
      if (isNearBottom) {
        bottomRef.current?.scrollIntoView({ behavior: "auto" });
      }
    }
  }, [messages, isBusy, loadingModel]);

  const handleModelChange = async (filename) => {
    const seq = ++modelChangeSeqRef.current;
    setCloudActive(false);
    if (!filename) {
      if (status.ready) {
        setIsBusy(true);
        try {
          await stopLlm();
          setStatus((prev) => ({ ...prev, ready: false, running: false }));
          setSelectedModel("");
          applyChatSettings({ model: "" }, { persist: Boolean(activeConversationId) });
          setMessages([]);
          setTokenUsage({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
        } catch (err) {
          showAlert({ title: "Unload Failed", message: err.message || String(err), danger: true });
        } finally {
          setIsBusy(false);
        }
      }
      return;
    }

    setSelectedModel(filename);
    localStorage.setItem("selectedLlmModel", filename);
    onPreferredModelChange?.(filename);
    // The model belongs to this conversation now, so the next answer names it.
    applyChatSettings({ model: filename }, { persist: Boolean(activeConversationId) });
    setIsBusy(true);
    setLoadingModel(filename);
    try {
      // Unload active image engine if running
      if (setActiveModel) setActiveModel(null);
      if (setServerRunning) setServerRunning(false);

      const result = await startLlm(filename, {
        threads: textSettings?.threads || specs?.cpu_cores_physical || 4,
        contextSize: textSettings?.contextSize ?? 0,
        gpuLayers: textSettings?.gpuLayers ?? -1,
        enableThinking: textSettings?.enableThinking === true,
        flashAttn: textSettings?.flashAttn,
        cacheTypeK: textSettings?.cacheTypeK,
        cacheTypeV: textSettings?.cacheTypeV,
        mlock: textSettings?.mlock,
        mmap: textSettings?.mmap,
        cachePrompt: textSettings?.cachePrompt,
        defragThold: textSettings?.defragThold,
        batchSize: textSettings?.batchSize,
        ubatchSize: textSettings?.ubatchSize,
        performanceProfile: textSettings?.performanceProfile,
        preferredBackend: textSettings?.preferredBackend,
      });
      setStatus({ ...status, ...result, ready: true, running: true, settings: result.settings });
      if (result.settings?.kvCacheNotice) {
        showAlert({ title: "KV Cache Changed", message: result.settings.kvCacheNotice });
      }
      // Keep the visible conversation when it loads a model from its own
      // settings. Only a brand-new chat starts with an empty message list.
      if (!activeConversationId) {
        setMessages([]);
        setTokenUsage({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
      }
    } catch (err) {
      if (seq === modelChangeSeqRef.current) {
        if (err.code === "MODEL_CORRUPTED") {
          // Keep using the model that was already loaded. Only the damaged
          // choice is refused.
          const keepModel = status.settings?.model || "";
          setSelectedModel(keepModel);
          if (keepModel) {
            localStorage.setItem("selectedLlmModel", keepModel);
            onPreferredModelChange?.(keepModel);
          }
          const openModels = await showConfirm({
            title: "Model File Damaged",
            message: err.message,
            confirmLabel: "Open Model Manager",
            cancelLabel: "Later",
            danger: true,
          });
          if (openModels && onNavigate) onNavigate("models");
        } else {
          showAlert({ title: "Text Model Load Failed", message: err.message, danger: true });
        }
      }
    } finally {
      setLoadingModel(null);
      setIsBusy(false);
    }
  };

  const handleCancelLlmLoad = async () => {
    try {
      await stopLlm();
    } catch (_) {}
    setLoadingModel(null);
    setIsBusy(false);
    setSelectedModel("");
  };

  const testLocalModel = async () => {
    if (!status.ready) return { ok: false, message: "Load a model first, then test it." };
    const started = performance.now();
    try {
      const result = await chatWithLlm(
        [{ role: "user", content: "Reply with the single word OK." }],
        { temperature: 0, maxTokens: 8 },
      );
      const seconds = (performance.now() - started) / 1000;
      return {
        ok: true,
        message: `The model answered in ${seconds.toFixed(1)} s.`,
        detail: String(result.content || "").trim().slice(0, 160),
      };
    } catch (err) {
      return { ok: false, message: err.message || String(err) };
    }
  };

  const testCloudModel = async () => {
    if (!cloudKey.trim()) return { ok: false, message: "Enter an API key first." };
    try {
      const result = await testCloudConnection({ ...cloud, apiKey: cloudKey });
      return {
        ok: true,
        message: `The API answered in ${(Number(result.latencyMs || 0) / 1000).toFixed(1)} s.`,
        detail: result.sample ? `Reply: ${result.sample}` : "",
      };
    } catch (err) {
      return { ok: false, message: err.message || String(err) };
    }
  };

  const sendCloudMessage = async (text, { baseMessages = messages, editHistory = null, previousVersions = null } = {}) => {
    if (!cloudKey.trim()) {
      showAlert?.({ title: "API key needed", message: "Enter the API key again. The key stays in this tab only.", danger: true });
      return;
    }
    if (attachments.length > 0) {
      showAlert?.({ title: "Cloud chat is text only", message: "Remove the attached file or image, or switch to a local vision model." });
      return;
    }

    let convId = activeConversationId;
    let isNew = false;
    if (!convId) {
      convId = "chat_" + Date.now();
      setActiveConversationId(convId);
      isNew = true;
    }

    const userMessage = { role: "user", content: text, ...(editHistory?.length ? { editHistory } : {}) };
    const nextMessages = [...baseMessages, userMessage];
    const firstTitle = isNew ? (text.slice(0, 26) + (text.length > 26 ? "..." : "")) : null;
    const answerMeta = {
      model: `cloud:${cloud.model}`,
      chatSettings: sanitizeChatSettings(chatSettingsRef.current),
      ...(previousVersions?.length ? { previousVersions } : {}),
    };
    saveChatState(convId, nextMessages, `cloud:${cloud.model}`, firstTitle);
    setMessages([...nextMessages, {
      role: "assistant",
      content: "",
      generationStats: { status: "starting", tokens: 0, seconds: 0, cloud: true },
      ...answerMeta,
    }]);
    setInput("");
    setIsBusy(true);
    followGenerationRef.current = true;
    const started = performance.now();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    let partial = "";

    const updateStreamingMessage = () => {
      const seconds = (performance.now() - started) / 1000;
      const tokens = estimateTokens(partial);
      setMessages((prev) => {
        const updated = [...prev];
        const last = updated[updated.length - 1];
        if (!last || last.role !== "assistant") return prev;
        updated[updated.length - 1] = {
          ...last,
          content: partial,
          generationStats: {
            status: "streaming",
            tokens,
            tokensPerSecond: tokens / Math.max(0.1, seconds),
            seconds,
            cloud: true,
          },
        };
        return updated;
      });
    };

    try {
      const systemPrompt = resolveSystemPrompt(chatSettings, textSettings?.systemPrompt, "You are a helpful AI assistant.");
      const history = baseMessages
        .filter((message) => !message.error && !message.streamError && (message.role === "user" || message.role === "assistant"))
        .map((message) => ({
          role: message.role,
          content: Array.isArray(message.content)
            ? message.content.map((item) => (item.type === "text" ? item.text : "[image]")).join("\n")
            : String(message.content || ""),
        }))
        .filter((message) => message.content.trim());

      const response = await streamCloudChat(
        { ...cloud, apiKey: cloudKey },
        buildChatRequestMessages({ systemPrompt, messages: [...history, userMessage] }),
        {
          temperature: chatSettings.temperature,
          maxTokens: chatSettings.maxTokens,
          signal: controller.signal,
        },
        (event) => {
          if (event.type === "delta" && event.content) {
            partial += event.content;
            updateStreamingMessage();
          }
        },
      );

      const content = partial || response.content;
      if (!content.trim()) throw new Error("The model returned an empty reply. Try again.");
      const seconds = (performance.now() - started) / 1000;
      const tokens = Number(response.usage?.completion_tokens) || estimateTokens(content);
      const finalMessages = [...nextMessages, {
        role: "assistant",
        content,
        generationStats: {
          status: "complete",
          tokens,
          tokensPerSecond: tokens / Math.max(0.1, seconds),
          seconds,
          cloud: true,
        },
        ...answerMeta,
      }];
      setMessages(finalMessages);
      saveChatState(convId, finalMessages, `cloud:${cloud.model}`);
      if (voiceReply && content) speakReply(content);
    } catch (err) {
      const seconds = (performance.now() - started) / 1000;
      if (err.name === "AbortError") {
        const stoppedContent = partial.trim() ? partial : "Stopped before the model sent any text.";
        const finalMessages = [...nextMessages, {
          role: "assistant",
          content: stoppedContent,
          stopped: true,
          generationStats: { status: "stopped", tokens: estimateTokens(partial), seconds, cloud: true },
          ...answerMeta,
        }];
        setMessages(finalMessages);
        saveChatState(convId, finalMessages, `cloud:${cloud.model}`);
      } else {
        const finalMessages = [...nextMessages, {
          role: "assistant",
          content: partial,
          streamError: err.message || String(err),
          generationStats: { status: "error", tokens: estimateTokens(partial), seconds, cloud: true },
          ...answerMeta,
        }];
        setMessages(finalMessages);
        saveChatState(convId, finalMessages, `cloud:${cloud.model}`);
      }
    } finally {
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
      setIsBusy(false);
      setTimeout(() => { followGenerationRef.current = false; }, 300);
    }
  };

  const handleCleanupChanged = async () => {
    try {
      const list = await listLlmConversations();
      setConversations(list);
      if (activeConversationId && !list.some((conversation) => conversation.id === activeConversationId)) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (_) {}
  };

  const handleGuidedDownload = async (model) => {
    try {
      await downloadLlmModel(model.downloadUrl, model.filename);
      setGuidedOpen(false);
      await showAlert({
        title: "Download started",
        message: `${model.label} is downloading. Follow the progress in Model Manager, then load it and send your message again.`,
      });
      onNavigate?.("models");
    } catch (err) {
      await showAlert({ title: "Download failed", message: err.message || String(err), danger: true });
    }
  };

  const sendFirstMessage = async () => {
    const prompt = "Hello! Please introduce yourself in two sentences and tell me what you can help me with.";
    if (cloudActive) return sendCloudMessage(prompt);
    if (status.ready) return sendMessage(prompt);
  };

  const handleNewChat = () => {
    setActiveConversationId(null);
    setReplyContext(null);
    chatSettingsRef.current = CHAT_SETTINGS_DEFAULTS;
    setChatSettings(CHAT_SETTINGS_DEFAULTS);
    settingsConflictRef.current = null;
    setSettingsConflict(null);
    setSelectedPromptId("");
    setPromptName("");
  };

  const speakReply = (textToSpeak) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak.replace(/[*_#`>]/g, "").slice(0, 400));
    const langBase = String(speechLang || "en-US").split("-")[0];
    const voices = window.speechSynthesis.getVoices?.() || [];
    const match = voices.find((v) => v.lang?.toLowerCase().startsWith(langBase));
    if (match) utterance.voice = match;
    utterance.lang = speechLang || "en-US";
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  };

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showAlert({ title: "Voice Not Supported", message: "This browser has no SpeechRecognition. Try Chrome or Edge." });
      return;
    }
    const recognition = new SR();
    recognition.lang = speechLang || "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || "";
      setInput((prev) => (prev.trim() ? prev.trim() + " " : "") + transcript);
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch (_) {
      setListening(false);
    }
  };

  const sendMessage = async (overrideText, { baseMessages = messages, seed = undefined, editHistory = null, continuation = null, previousVersions = null } = {}) => {
    const isContinuation = Boolean(continuation && typeof continuation.prefix === "string");
    const text = isContinuation ? "" : String(overrideText ?? input).trim();
    const hasAttachments = attachments.length > 0;
    if ((!text && !hasAttachments && !isContinuation) || isBusy || attachmentReading) return;
    if (cloudActive) return sendCloudMessage(text);
    if (!status.ready && !status.canAutoReload) {
      // No model yet: show the three-model shelf instead of a dead send button.
      setGuidedOpen(true);
      return;
    }
    if (chatSettings.model && status.settings?.model && chatSettings.model !== status.settings.model) {
      showAlert({
        title: "Model Not Loaded",
        message: `This conversation uses ${chatSettings.model}. Load it with the Load Model button above before sending.`,
        danger: true,
      });
      return;
    }

    // A local generation must not start on a machine that cannot hold the
    // model. A two-line plan is shown before any text is written.
    try {
      const memory = await getGenerationMemoryCheck(conversationModel, chatSettings.contextSize || textSettings?.contextSize || 0);
      if (memory.warning) {
        const proceed = await showConfirm({
          title: tr("Low memory"),
          message: `${tr("This model needs about")} ${memory.requiredLabel} ${tr("of memory, but only")} ${memory.availableLabel} ${tr("is free.")}\n\n${(memory.steps || []).map((step) => tr(step)).join("\n")}`,
          confirmLabel: tr("Continue anyway"),
          cancelLabel: tr("Cancel"),
          danger: true,
        });
        if (!proceed) return;
      }
    } catch (_) {
      // A failed preflight must not block a send; the server still reports OOM.
    }

    let convId = activeConversationId;
    let isNew = false;
    if (!convId) {
      convId = "chat_" + Date.now();
      setActiveConversationId(convId);
      isNew = true;
    }

    const replyForSend = !isContinuation && replyContext && replyContext.conversationId === convId ? replyContext : null;

    const documentAttachments = attachments.filter((att) => att.type === "document");
    const attachmentContext = buildAttachmentContext(attachments);
    const attachmentMetadata = buildAttachmentMetadata(attachments, attachmentContext.truncatedNames);

    const imageAttachments = attachments.filter(att => att.type === "image");
    const conversationHasImage = baseMessages.some(messageContainsImage);
    const requestHasImage = imageAttachments.length > 0 || conversationHasImage;
    const visionInstruction = requestHasImage
      ? "For images in this conversation: answer in natural language, describe the actual image content, and read visible text carefully when relevant. If the user asks a follow-up like \"what is this\" or \"explain\", treat it as referring to the most recent image unless they say otherwise. Do not output raw JSON, arrays, bounding boxes, OCR layout objects, UI class names, or detection labels unless the user explicitly asks for that format."
      : "";
    const fallbackPrompt = imageAttachments.length > 0
      ? "Describe what is visible in the image."
      : (documentAttachments.length > 0 ? "Please review the attached file(s)." : "");
    const requestText = (text && text !== "?" ? text : "") || fallbackPrompt;
    const displayText = text || fallbackPrompt;
    const requestCombinedText = [
      requestText,
      attachmentContext.text,
    ].filter(Boolean).join("\n\n").trim();
    const displayCombinedText = displayText;

    let userMessageContent;
    let requestUserMessageContent;
    if (imageAttachments.length > 0) {
      userMessageContent = [
        {
          type: "text",
          text: displayCombinedText
        },
        ...imageAttachments.map((img) => ({
          type: "image_url",
          image_url: {
            url: img.dataUrl
          }
        }))
      ];
      requestUserMessageContent = [
        {
          type: "text",
          text: requestCombinedText
        },
        ...imageAttachments.map((img) => ({
          type: "image_url",
          image_url: {
            url: img.sendDataUrl || img.dataUrl
          }
        }))
      ];
    } else {
      userMessageContent = displayCombinedText;
      requestUserMessageContent = requestCombinedText;
    }

    const continuationPrefix = isContinuation ? String(continuation.prefix || "").trimEnd() : "";
    const continuationResume = continuationPrefix ? `${continuationPrefix} ` : "";
    const userMessage = {
      role: "user",
      content: userMessageContent,
      ...(attachmentMetadata.length > 0 ? { attachments: attachmentMetadata } : {}),
      ...(editHistory?.length ? { editHistory } : {}),
      ...(replyForSend ? { replyTo: { messageIndex: replyForSend.messageIndex, role: replyForSend.role, excerpt: replyForSend.excerpt } } : {}),
    };
    const nextMessages = isContinuation
      ? [...baseMessages, {
          role: "assistant",
          content: continuationPrefix,
          generationStats: { status: "starting", tokens: 0, tokensPerSecond: 0, seconds: 0, resumed: true },
        }]
      : [...baseMessages, userMessage];
    const requestConversationMessages = isContinuation
      ? [
          ...baseMessages,
          { role: "assistant", content: continuationPrefix },
          { role: "user", content: "Continue this answer from exactly where it stopped. Do not repeat the text already written." },
        ]
      : [...baseMessages, { role: "user", content: requestUserMessageContent }];
    const answerMeta = {
      model: conversationModel,
      chatSettings: sanitizeChatSettings(chatSettingsRef.current),
      ...(previousVersions?.length ? { previousVersions } : {}),
    };
    followGenerationRef.current = true;
    setMessages(nextMessages);
    setInput("");
    setReplyContext(null);
    setIsBusy(true);

    const displayTitleText = text || (imageAttachments.length > 0 ? "Sent Image" : "Sent File");
    const firstTitle = isNew ? (displayTitleText.slice(0, 26) + (displayTitleText.length > 26 ? "..." : "")) : null;
    saveChatState(convId, nextMessages, conversationModel, firstTitle);

    const requestStartedAt = performance.now();
    setMessages(isContinuation
      ? nextMessages.map((message, index) => index === nextMessages.length - 1
        ? { ...message, generationStats: { ...message.generationStats, vision: requestHasImage, web: useWebSearch } }
        : message)
      : [...nextMessages, {
          role: "assistant",
          content: "",
          generationStats: { status: "starting", tokens: 0, tokensPerSecond: 0, seconds: 0, vision: requestHasImage, web: useWebSearch },
          ...answerMeta,
        }]);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let assistantText = "";
    let rawAssistantText = "";
    let assistantReasoning = "";
    let streamedTokens = 0;
    let firstTokenAt = null;
    let thinkingStartedAt = null;
    let thinkingEndedAt = null;
    let thinkingDuration = 0;

    try {
      const systemPrompt = resolveSystemPrompt(chatSettings, textSettings?.systemPrompt);
      const combinedSystemPrompt = [
        systemPrompt.trim(),
        visionInstruction,
        buildReplyPromptContext(replyForSend),
      ].filter(Boolean).join("\n\n");
      const requestMessages = buildChatRequestMessages({
        systemPrompt: combinedSystemPrompt,
        messages: requestConversationMessages,
      });
      const promptTokenEstimate = requestMessages.reduce((sum, message) => {
        const messageText = Array.isArray(message.content)
          ? message.content.map((item) => item.text || "").join(" ")
          : (message.content || "");
        return sum + estimateTokens(messageText);
      }, 0);
      setTokenUsage({
        prompt_tokens: promptTokenEstimate,
        completion_tokens: 0,
        total_tokens: promptTokenEstimate,
      });

      const thinkingEnabled = deepThinkEnabled;
      const availableForReply = Math.max(16, modelContextLimit - promptTokenEstimate - 64);
      const effectiveMaxTokens = Math.min(chatSettings.maxTokens, availableForReply);

      // The answer runs on the server, so closing this tab no longer stops it.
      // The browser follows the job and shows the text as it grows.
      const savedConversation = conversations.find((conversation) => conversation.id === convId);
      const job = await startChatJob({
        conversationId: convId,
        conversation: {
          id: convId,
          title: firstTitle || savedConversation?.title || "Chat Session",
          model: conversationModel,
          chatSettings: sanitizeChatSettings(chatSettingsRef.current),
          createdAt: savedConversation?.createdAt,
          timestamp: Date.now(),
          pinned: savedConversation?.pinned === true,
          pinnedAt: savedConversation?.pinnedAt,
          archived: savedConversation?.archived === true,
          archivedAt: savedConversation?.archivedAt,
          tags: savedConversation?.tags || [],
          tagsUpdatedAt: savedConversation?.tagsUpdatedAt || 0,
          messages: nextMessages,
        },
        continuation: isContinuation,
        messages: requestMessages,
        options: {
          temperature: chatSettings.temperature,
          maxTokens: effectiveMaxTokens,
          topP: chatSettings.topP,
          topK: textSettings?.topK,
          minP: textSettings?.minP,
          repeatPenalty: textSettings?.repeatPenalty,
          seed: seed ?? textSettings?.seed,
          enableThinking: thinkingEnabled,
          useWeb: useWebSearch,
          timeFilter: webTimeFilter,
        },
      });
      activeJobRef.current = job.id;
      if (job.notice) {
        showAlert({ title: tr("Local model reloaded"), message: tr(job.notice) });
      }

      const response = await waitForChatJob(job.id, {
        signal: controller.signal,
        intervalMs: 600,
        onUpdate: (snapshot) => {
          const now = performance.now();
          if (snapshot.content && firstTokenAt === null) firstTokenAt = now;
          streamedTokens = snapshot.tokens || streamedTokens;
          const elapsedSeconds = (now - requestStartedAt) / 1000;
          const serverFirstTokenMs = snapshot.firstTokenMs ?? snapshot.generationStats?.firstTokenMs ?? null;
          const firstTokenMs = serverFirstTokenMs !== null && serverFirstTokenMs !== undefined
            ? Number(serverFirstTokenMs)
            : (firstTokenAt ? firstTokenAt - requestStartedAt : null);
          const generationSeconds = firstTokenAt
            ? Math.max(0.05, (now - firstTokenAt) / 1000)
            : Math.max(0.05, elapsedSeconds);

          rawAssistantText = snapshot.content || "";
          const processed = processMessageContent(rawAssistantText, snapshot.reasoning || "", deepThinkEnabled);
          assistantText = processed.content;
          assistantReasoning = processed.reasoning;

          if (processed.reasoning && !thinkingStartedAt) thinkingStartedAt = now;
          if (processed.content && thinkingStartedAt && !thinkingEndedAt) {
            thinkingEndedAt = now;
            thinkingDuration = (thinkingEndedAt - thinkingStartedAt) / 1000;
          }
          const currentThinkingDuration = thinkingEndedAt
            ? thinkingDuration
            : (thinkingStartedAt ? (now - thinkingStartedAt) / 1000 : 0);

          tokenBufferRef.current = {
            content: processed.content,
            reasoning: processed.reasoning,
            thinkingDuration: currentThinkingDuration,
            stats: buildStreamingStats({
              tokens: streamedTokens,
              firstTokenMs,
              elapsedSeconds,
              decodeSeconds: generationSeconds,
              web: useWebSearch,
              vision: requestHasImage,
            }),
          };

          if (!rafRef.current) {
            rafRef.current = requestAnimationFrame(() => {
              const buffer = tokenBufferRef.current;
              if (buffer) {
                setMessages((prev) => {
                  const updated = [...prev];
                  if (updated.length > 0 && updated[updated.length - 1].role === "assistant") {
                    updated[updated.length - 1] = {
                      ...updated[updated.length - 1],
                      content: isContinuation ? `${continuationResume}${buffer.content}` : buffer.content,
                      reasoning: buffer.reasoning,
                      thinkingDuration: buffer.thinkingDuration,
                      generationStats: buffer.stats,
                    };
                  }
                  return updated;
                });
                tokenBufferRef.current = null;
              }
              rafRef.current = null;
            });
          }
        },
      });
      activeJobRef.current = null;

      const completedAt = performance.now();
      let finalThinkingDuration = thinkingDuration;
      if (thinkingStartedAt && !thinkingEndedAt) {
        thinkingEndedAt = completedAt;
        finalThinkingDuration = (thinkingEndedAt - thinkingStartedAt) / 1000;
      }

      const exactTokens = Number(response.generationStats?.tokens) || Number(response.tokens) || streamedTokens;
      const localFirstTokenMs = firstTokenAt ? firstTokenAt - requestStartedAt : null;
      const generationStats = finalizeGenerationStats({
        serverStats: response.generationStats,
        fallbackTokens: exactTokens,
        fallbackFirstTokenMs: localFirstTokenMs,
        elapsedSeconds: (completedAt - requestStartedAt) / 1000,
        finishReason: response.finishReason || response.generationStats?.finishReason,
      });
      
      const processed = processMessageContent(response.content || rawAssistantText || assistantText, response.reasoning || assistantReasoning, deepThinkEnabled);
      const finalAnswer = {
        role: "assistant",
        content: isContinuation ? `${continuationResume}${processed.content}` : processed.content,
        reasoning: processed.reasoning,
        thinkingDuration: finalThinkingDuration,
        generationStats,
        webSources: response.webSources || [],
        ...answerMeta,
      };
      const finalMessages = isContinuation
        ? [...baseMessages, finalAnswer]
        : [...nextMessages, finalAnswer];
      setMessages(finalMessages);
      saveChatState(convId, finalMessages, conversationModel);
      if (voiceReply && processed.content) {
        speakReply(processed.content);
      }
      const finalCompletionEstimate = Math.max(
        exactTokens,
        estimateTokens(processed.content) + estimateTokens(processed.reasoning)
      );
      const finalUsageEstimate = {
        prompt_tokens: promptTokenEstimate,
        completion_tokens: finalCompletionEstimate,
        total_tokens: promptTokenEstimate + finalCompletionEstimate,
      };
      setTokenUsage(response.usage
        ? {
            prompt_tokens: Math.max(Number(response.usage.prompt_tokens) || 0, finalUsageEstimate.prompt_tokens),
            completion_tokens: Math.max(Number(response.usage.completion_tokens) || 0, finalUsageEstimate.completion_tokens),
            total_tokens: Math.max(Number(response.usage.total_tokens) || 0, finalUsageEstimate.total_tokens),
          }
        : finalUsageEstimate
      );
      
      // Clean up attached files on success
      setAttachments([]);
    } catch (err) {
      if (err.name === "AbortError") {
        if (activeJobRef.current) {
          cancelChatJob(activeJobRef.current).catch(() => {});
          activeJobRef.current = null;
        }
        setMessages((prev) => {
          const updated = [...prev];
          if (updated.length > 0 && updated[updated.length - 1].role === "assistant") {
            const lastMsg = updated[updated.length - 1];
            updated[updated.length - 1] = {
              ...lastMsg,
              content: String(lastMsg.content || "").trim() || "Stopped before the model sent any text.",
              stopped: true,
              generationStats: lastMsg.generationStats ? {
                ...lastMsg.generationStats,
                status: "stopped",
              } : { status: "stopped", tokens: 0, seconds: (performance.now() - requestStartedAt) / 1000 }
            };
            saveChatState(convId, updated, conversationModel);
          }
          return updated;
        });
      } else if (isServerStoppedError(err)) {
        // The server stopped while this tab was waiting. Keep the words that
        // arrived and offer Retry and Continue instead of a stuck bubble.
        const buffered = tokenBufferRef.current;
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        tokenBufferRef.current = null;
        const partialContent = buffered?.content || assistantText || "";
        const partialReasoning = buffered?.reasoning || assistantReasoning || "";
        const partialTokens = Number(buffered?.stats?.tokens) || Number(streamedTokens) || estimateTokens(partialContent);
        const elapsedSeconds = Math.max(0.05, (performance.now() - requestStartedAt) / 1000);
        const interruptedAnswer = {
          role: "assistant",
          content: isContinuation ? `${continuationResume}${partialContent}` : partialContent,
          reasoning: partialReasoning,
          thinkingDuration: buffered?.thinkingDuration ?? thinkingDuration,
          interrupted: true,
          interruptedAt: new Date().toISOString(),
          generationStats: {
            status: "interrupted",
            tokens: partialTokens,
            tokensPerSecond: 0,
            seconds: elapsedSeconds,
            firstTokenMs: firstTokenAt ? firstTokenAt - requestStartedAt : null,
            vision: requestHasImage,
            web: useWebSearch,
          },
          ...answerMeta,
        };
        const interrupted = isContinuation
          ? [...baseMessages, interruptedAnswer]
          : [...nextMessages, interruptedAnswer];
        setMessages(interrupted);
        saveChatState(convId, interrupted, conversationModel);
        showAlert({
          title: tr("Local model stopped"),
          message: tr("The local model server stopped while it was answering. Your text is kept. Retry or continue when the server is back."),
          danger: true,
        });
      } else {
        const finalMessages = isContinuation
          ? [...baseMessages, { role: "assistant", content: `${continuationResume}\n\nError: ${err.message}`, error: true }]
          : [...nextMessages, { role: "assistant", content: `Error: ${err.message}`, error: true, ...answerMeta }];
        setMessages(finalMessages);
        saveChatState(convId, finalMessages, conversationModel);
      }
    } finally {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      tokenBufferRef.current = null;
      setIsBusy(false);
      abortControllerRef.current = null;
      activeJobRef.current = null;
      setTimeout(() => {
        followGenerationRef.current = false;
      }, 250);
    }
  };

  const downloadTextFile = (content, filename, type) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // The server writes the same bytes in app/exports/ and gives them back for
  // the browser download, so the key and the downloads folder both keep a copy.
  const exportConversation = useCallback(async (format) => {
    if (messages.length === 0) return;
    const saved = conversations.find((conversation) => conversation.id === activeConversationId);
    const title = saved?.title || "Conversation";
    const conversation = {
      ...(saved || { id: activeConversationId || `chat_${Date.now()}`, timestamp: Date.now() }),
      title,
      messages,
      chatSettings: sanitizeChatSettings(chatSettingsRef.current),
    };
    try {
      const exported = await exportLlmConversation({ conversation, format, instruction: readExportImportInstruction() });
      const mime = format === "json" ? "application/json;charset=utf-8"
        : format === "txt" ? "text/plain;charset=utf-8"
        : "text/markdown;charset=utf-8";
      downloadTextFile(exported.content, exported.filename, mime);
      showAlert?.({ title: tr("Conversation exported"), message: `${exported.path} · ${exported.bytes} B` });
    } catch (err) {
      showAlert?.({ title: tr("Export failed"), message: err.message || String(err), danger: true });
    }
  }, [messages, conversations, activeConversationId, showAlert]);

  // Export a saved conversation straight from the list, without opening it.
  const exportSavedConversation = useCallback(async (id, format = "md") => {
    const saved = conversations.find((conversation) => conversation.id === id);
    try {
      const exported = await exportLlmConversation({ conversation: saved, id, format, instruction: readExportImportInstruction() });
      const mime = format === "txt" ? "text/plain;charset=utf-8" : "text/markdown;charset=utf-8";
      downloadTextFile(exported.content, exported.filename, mime);
      showAlert?.({ title: tr("Conversation exported"), message: `${exported.path} · ${exported.bytes} B` });
    } catch (err) {
      showAlert?.({ title: tr("Export failed"), message: err.message || String(err), danger: true });
    }
  }, [conversations, showAlert]);

  const exportMarkdown = useCallback(() => { exportConversation("md"); }, [exportConversation]);
  const exportText = useCallback(() => { exportConversation("txt"); }, [exportConversation]);

  const exportAllMarkdownFile = useCallback(async () => {
    try {
      const exported = await exportAllLlmConversationsMarkdown(readExportImportInstruction());
      downloadTextFile(exported.content, exported.filename, "text/markdown;charset=utf-8");
      showAlert?.({
        title: tr("All conversations exported"),
        message: `${exported.count} ${exported.count === 1 ? tr("conversation") : tr("conversations")} · ${exported.path} · ${exported.bytes} B`,
      });
    } catch (err) {
      showAlert?.({ title: tr("Export failed"), message: err.message || String(err), danger: true });
    }
  }, [showAlert]);

  const copySavedConversation = useCallback(async (id) => {
    const found = conversations.find((conversation) => conversation.id === id);
    if (!found) return;
    const saved = withExportInstruction(found, readExportImportInstruction());
    const ok = await copyText(buildConversationClipboard(saved));
    showAlert?.({
      title: ok ? tr("Conversation copied") : tr("Copy failed"),
      message: ok ? tr("The whole conversation is in the clipboard.") : tr("The browser did not allow the copy. Select the text and copy it by hand."),
      danger: !ok,
    });
  }, [conversations, showAlert]);

  const exportAllMarkdown = useCallback(async () => {
    setShowExportMenu(false);
    try {
      const exported = await exportAllLlmConversations(readExportImportInstruction());
      const anchor = document.createElement("a");
      anchor.href = exported.downloadUrl;
      anchor.download = exported.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      showAlert?.({
        title: tr("All conversations exported"),
        message: `${exported.count} .md files · ${exported.folder} · ${exported.path}`,
      });
    } catch (err) {
      showAlert?.({ title: tr("Export failed"), message: err.message || String(err), danger: true });
    }
  }, [showAlert]);

  useEffect(() => {
    if (exportSignal > 0) exportMarkdown();
  }, [exportSignal, exportMarkdown]);

  const exportHtml = useCallback(async () => {
    if (messages.length === 0) return;
    const title = conversations.find((conversation) => conversation.id === activeConversationId)?.title || "Conversation";
    let fontDataUrl = "";
    try {
      const response = await fetch("/fonts/outfit-latin.woff2");
      if (response.ok) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        fontDataUrl = `data:font/woff2;base64,${btoa(binary)}`;
      }
    } catch (_) {
      // The system font stack still renders the page on a normal computer.
    }
    const html = buildConversationHtml(messages, {
      title,
      fontDataUrl,
      systemPrompt: effectiveExportInstruction(readExportImportInstruction(), chatSettingsRef.current.systemPrompt),
      process: (message) => processMessageContent(
        Array.isArray(message.content) ? "" : (message.content || ""),
        message.reasoning || "",
        deepThinkEnabled
      ),
    });
    const filename = conversationFilename(title, new Date(), "html");
    downloadTextFile(html, filename, "text/html;charset=utf-8");
    showAlert?.({ title: "Conversation exported", message: `${filename} — ${tr("one file, works offline")}` });
  }, [messages, conversations, activeConversationId, deepThinkEnabled, showAlert]);

  const exportJson = useCallback(() => { exportConversation("json"); }, [exportConversation]);

  const handleApplyPrompt = () => {
    const item = findPrompt(promptLibrary, selectedPromptId);
    if (!item) return;
    applyChatSettings({ systemPrompt: item.prompt });
  };

  const handleSavePrompt = () => {
    if (!chatSettings.systemPrompt.trim()) {
      showAlert({ title: "Nothing to save", message: "Write a system instruction first.", danger: true });
      return;
    }
    try {
      const result = addPrompt(promptLibrary, { name: promptName, prompt: chatSettings.systemPrompt });
      const saved = savePromptLibrary(result.library);
      setPromptLibrary(saved);
      setSelectedPromptId(result.item.id);
      setPromptName("");
    } catch (err) {
      showAlert({ title: "Instruction not saved", message: err.message || String(err), danger: true });
    }
  };

  const handleRenamePrompt = () => {
    const item = findPrompt(promptLibrary, selectedPromptId);
    if (!item) return;
    try {
      const next = renamePrompt(promptLibrary, item.id, promptName);
      setPromptLibrary(savePromptLibrary(next));
      setSelectedPromptId(item.id);
      setPromptName("");
      showAlert({ title: tr("Instruction renamed"), message: `"${item.name}" → "${promptName.trim()}"` });
    } catch (err) {
      showAlert({ title: tr("Instruction not renamed"), message: err.message || String(err), danger: true });
    }
  };

  const handleDeletePrompt = async () => {
    const item = findPrompt(promptLibrary, selectedPromptId);
    if (!item) return;
    const ok = await showConfirm({
      title: "Delete this instruction?",
      message: `Delete "${item.name}" from the library? Conversations already using it keep their prompt.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    const next = removePrompt(promptLibrary, item.id);
    setPromptLibrary(savePromptLibrary(next));
    setSelectedPromptId("");
  };

  const handleExportPromptLibrary = () => {
    if (promptLibrary.length === 0) return;
    const exported = buildPromptLibraryExport(promptLibrary);
    const filename = `prompt-library-${new Date().toISOString().slice(0, 10)}.json`;
    downloadTextFile(JSON.stringify(exported, null, 2), filename, "application/json;charset=utf-8");
    showAlert({ title: "Instruction library exported", message: `${exported.prompts.length} instruction(s) saved to ${filename}.` });
  };

  const handleImportPromptLibrary = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error("This file is larger than 2 MB. Choose a prompt-library export file.");
      const imported = parsePromptLibraryImport(await file.text());
      const result = mergePromptLibraries(promptLibrary, imported);
      setPromptLibrary(savePromptLibrary(result.library));
      setSelectedPromptId("");
      showAlert({
        title: result.added > 0 ? "Instruction library imported" : "No new instruction",
        message: result.added > 0
          ? `${result.added} instruction(s) added. Existing names were kept.`
          : "Every instruction in the file already exists in this library.",
      });
    } catch (err) {
      showAlert({ title: "Instruction library not imported", message: err.message || String(err), danger: true });
    }
  };

  const handleResetChatSettings = () => {
    applyChatSettings(CHAT_SETTINGS_DEFAULTS);
    setSelectedPromptId("");
    setPromptName("");
  };

  const handleClearChat = () => {
    setMessages([]);
    setTokenUsage({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
    if (activeConversationId) {
      saveChatState(activeConversationId, [], conversationModel);
    }
  };

  return (
    <div className="text-chat-layout" style={{ display: "flex", height: "100%", width: "100%", boxSizing: "border-box", overflow: "hidden" }}>
      <section className="text-chat-main" style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column" }}>
        {/* ─── Header ─────────────────────────────────────────── */}
        <div className="text-chat-header">
          <div className="text-chat-header-left">
            <button
              onClick={() => setShowConversationPanel(true)}
              className="m3-btn m3-btn-tonal"
              style={{
                height: "34px", width: "34px", padding: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                borderRadius: "var(--md-shape-corner-medium)", cursor: "pointer",
                background: showConversationPanel ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-variant)",
                color: showConversationPanel ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface)",
                border: "1px solid var(--border-color)", flexShrink: 0
              }}
              title={tr("Conversations")}
              aria-label={tr("Open conversations")}
            >
              <History size={17} />
            </button>

            <button
              onClick={openConversationSearch}
              className="m3-btn m3-btn-tonal"
              style={{
                height: "34px", width: "34px", padding: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                borderRadius: "var(--md-shape-corner-medium)", cursor: "pointer",
                background: "var(--md-sys-color-surface-variant)",
                color: "var(--md-sys-color-on-surface)",
                border: "1px solid var(--border-color)", flexShrink: 0
              }}
              title={tr("Search every message (Ctrl+K)")}
              aria-label={tr("Search every message")}
            >
              <Search size={17} />
            </button>

            <button
              onClick={handleNewChat}
              className="m3-btn m3-btn-tonal"
              style={{
                height: "34px", width: "34px", padding: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                borderRadius: "var(--md-shape-corner-medium)", cursor: "pointer",
                background: "var(--md-sys-color-surface-variant)",
                color: "var(--md-sys-color-on-surface)",
                border: "1px solid var(--border-color)", flexShrink: 0
              }}
              title={tr("Start New Chat")}
              aria-label={tr("Start a new conversation")}
              disabled={isBusy}
            >
              <Plus size={17} />
            </button>

            <div ref={modelMenuRef} className="chat-model-picker">
              <button
                ref={modelTriggerRef}
                onClick={() => {
                  if (isBusy) return;
                  modelFocusKeyRef.current = "ArrowDown";
                  setShowModelMenu(!showModelMenu);
                }}
                onKeyDown={(event) => {
                  if (isBusy || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
                  event.preventDefault();
                  modelFocusKeyRef.current = event.key;
                  setShowModelMenu(true);
                }}
                className={`chat-model-select-trigger ${showModelMenu ? "active" : ""}`}
                disabled={isBusy}
                title={tr("Select GGUF Model")}
                aria-haspopup="menu"
                aria-expanded={showModelMenu}
              >
                <span className="chat-model-select-label">
                  {cloudActive
                    ? `Cloud · ${cloud.model || "API"}`
                    : loadingModel
                      ? `${tr("Loading…")} ${loadingModel}`
                      : selectedModel
                        ? selectedModel
                        : tr("No model loaded (Select GGUF)")}
                </span>
                <ChevronDown size={14} className={`chat-model-select-arrow ${showModelMenu ? "open" : ""}`} />
              </button>

              {showModelMenu && (
                <div
                  className="chat-model-dropdown-menu"
                  role="menu"
                  aria-label={tr("Select GGUF Model")}
                  ref={modelMenuListRef}
                  onKeyDown={(event) => {
                    const menu = event.currentTarget;
                    handleMenuNavigation(event, menu, {
                      onClose: () => {
                        setShowModelMenu(false);
                        modelFocusKeyRef.current = "ArrowDown";
                      },
                      trigger: modelTriggerRef.current,
                    });
                  }}
                >
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={!selectedModel}
                    className={`chat-model-dropdown-item ${!selectedModel ? "selected" : ""}`}
                    onClick={() => {
                      handleModelChange("");
                      setShowModelMenu(false);
                    }}
                  >
                    {tr("No model loaded (Select GGUF)")}
                  </button>
                  {models.map((m) => {
                    const isActive = m.filename === status.settings?.model && status.ready;
                    const isSelected = m.filename === selectedModel;
                    return (
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={isSelected}
                        key={m.filename}
                        className={`chat-model-dropdown-item ${isSelected ? "selected" : ""} ${isActive ? "active" : ""}`}
                        onClick={() => {
                          handleModelChange(m.filename);
                          setShowModelMenu(false);
                        }}
                        title={m.filename}
                      >
                        <span className="chat-model-name-text">{m.filename}</span>
                        {isActive && <span className="chat-model-active-badge">Active</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {!cloudActive && (
              <span
                className={`chat-model-state ${loadingModel ? "loading" : status.ready ? "ready" : "offline"}`}
                role="status"
                aria-live="polite"
                title={loadingModel ? "The model is loading" : status.ready ? "The model is ready" : "No text model is loaded"}
              >
                <span className="chat-model-state-dot" />
                {loadingModel ? tr("Loading…") : status.ready ? tr("Ready") : tr("Not loaded")}
              </span>
            )}
            {cloudActive && (
              <button
                className="m3-btn m3-btn-outlined"
                onClick={() => setCloudActive(false)}
                disabled={isBusy}
                title={tr("Switch back to a local model")}
                style={{ height: "34px", padding: "0 10px", fontSize: "0.78rem", borderRadius: "var(--md-shape-corner-medium)", flexShrink: 0 }}
              >
                <Cloud size={13} /> {tr("Use local")}
              </button>
            )}
            {!cloudActive && selectedModel && (!status.ready || status.settings?.model !== selectedModel) && !loadingModel && (
              <button
                className="m3-btn m3-btn-filled chat-load-model-btn"
                onClick={() => handleModelChange(selectedModel)}
                disabled={isBusy}
                style={{
                  height: "38px", padding: "0 16px", fontSize: "0.85rem",
                  borderRadius: "var(--md-shape-corner-medium)",
                  background: "var(--md-sys-color-primary)",
                  color: "var(--md-sys-color-on-primary)",
                  cursor: "pointer", border: "none", fontWeight: "600",
                  display: "flex", alignItems: "center", gap: "6px"
                }}
              >
                Load Model
              </button>
            )}
          </div>

          <div className="text-chat-header-right">
            {/* Context gauge: shows the larger of the last request count and the
                live estimate so it stays accurate after reopening a chat. */}
            {(() => {
              const maxTokens = status.settings?.contextSize || 4096;
              const used = status.ready ? Math.max(Number(tokenUsage.total_tokens) || 0, draftTotalTokens) : 0;
              const percent = Math.min(100, Math.round((used / maxTokens) * 100));
              return (
                <div className="chat-context-gauge" style={{ display: "flex", alignItems: "center", gap: "7px", flexShrink: 0 }} title={`${tr("Context used")}: ${used} / ${maxTokens} tokens`} aria-label={`${tr("Context used")}: ${used} / ${maxTokens} tokens`}>
                  <div style={{ position: "relative", width: "32px", height: "32px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <svg width="32" height="32" viewBox="0 0 40 40">
                      <circle cx="20" cy="20" r="16" stroke="var(--border-color)" strokeWidth="3" fill="transparent" />
                      <circle cx="20" cy="20" r="16" stroke="var(--md-sys-color-primary)" strokeWidth="3" fill="transparent"
                        strokeDasharray={2 * Math.PI * 16}
                        strokeDashoffset={2 * Math.PI * 16 * (1 - percent / 100)}
                        strokeLinecap="round" transform="rotate(-90 20 20)"
                        style={{ transition: "stroke-dashoffset 0.35s" }}
                      />
                    </svg>
                    <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <span style={{ fontSize: "0.58rem", fontWeight: "700", lineHeight: 1 }}>{percent}%</span>
                    </div>
                  </div>
                  <div className="chat-context-labels" style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                    <span style={{ fontSize: "0.6rem", color: "var(--md-sys-color-outline)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>Context</span>
                    <span style={{ fontSize: "0.76rem", fontWeight: "600", color: "var(--md-sys-color-on-surface)" }}>{used} / {maxTokens}</span>
                  </div>
                </div>
              );
            })()}

            {(() => {
              const stats = conversationStats({ messages, model: conversationModel });
              const duration = stats.durationSeconds >= 60
                ? `${Math.floor(stats.durationSeconds / 60)} min ${Math.round(stats.durationSeconds % 60)} s`
                : `${stats.durationSeconds.toFixed(1)} s`;
              return (
                <div className="chat-stats-wrap" ref={statsRef}>
                  <button
                    ref={statsButtonRef}
                    type="button"
                    className="m3-btn m3-btn-outlined chat-stats-btn"
                    onClick={() => setShowStats((value) => !value)}
                    disabled={messages.length === 0}
                    aria-label={tr("Conversation statistics")}
                    aria-haspopup="dialog"
                    aria-expanded={showStats}
                    aria-controls="chat-stats-popover"
                    title={tr("Conversation statistics")}
                  >
                    <BarChart3 size={14} />
                    <span>{tr("Stats")}</span>
                  </button>
                  {showStats && (
                    <div ref={statsPopoverRef} id="chat-stats-popover" tabIndex={-1} className="chat-stats-popover" role="dialog" aria-labelledby="chat-stats-title">
                      <div id="chat-stats-title" className="chat-stats-title">{tr("This conversation")}</div>
                      <div className="chat-stats-row"><span>{tr("Messages")}</span><b>{stats.messages}</b></div>
                      <div className="chat-stats-row"><span>{tr("Approximate tokens")}</span><b>≈ {stats.tokens.toLocaleString()}</b></div>
                      <div className="chat-stats-row"><span>{tr("Total generation time")}</span><b><Clock size={11} /> {duration}</b></div>
                      <div className="chat-stats-row chat-stats-model"><span>{tr("Model used")}</span><b title={stats.model || undefined}>{stats.model || tr("No model")}</b></div>
                    </div>
                  )}
                </div>
              );
            })()}

            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              style={{ height: "32px", padding: "0 10px", display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", borderRadius: "var(--md-shape-corner-medium)" }}
              onClick={() => { setShowModelCompare(true); refresh().catch(() => {}); }}
              disabled={models.length < 2 || isBusy || cloudActive}
              title={tr("Ask the same question to two models and compare speed and answers")}
              aria-label={tr("Compare models")}
            >
              <Columns2 size={14} />
              <span>{tr("Compare")}</span>
            </button>

            <button
              type="button"
              className="m3-btn m3-btn-filled chat-export-md-btn"
              style={{ minHeight: "32px", height: "auto", padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", borderRadius: "var(--md-shape-corner-medium)" }}
              onClick={exportMarkdown}
              disabled={messages.length === 0 || isBusy}
              title={tr("Export this conversation as Markdown")}
            >
              <FileText size={14} />
              <span>{tr("Export Markdown")}</span>
            </button>

            <div className="chat-export-wrap" ref={exportMenuRef}>
              <button
                ref={exportTriggerRef}
                className="m3-btn m3-btn-outlined chat-export-btn"
                style={{ height: "32px", padding: "0 10px", display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", borderRadius: "var(--md-shape-corner-medium)" }}
                onClick={() => {
                  exportFocusKeyRef.current = "ArrowDown";
                  setShowExportMenu((value) => !value);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                  event.preventDefault();
                  exportFocusKeyRef.current = event.key;
                  setShowExportMenu(true);
                }}
                disabled={messages.length === 0 || isBusy}
                aria-haspopup="menu"
                aria-expanded={showExportMenu}
                aria-label={tr("Export this conversation")}
                title={tr("Export this conversation")}
              >
                <Download size={14} />
                <span>{tr("Export")}</span>
                <ChevronDown size={12} />
              </button>
              {showExportMenu && (
                <div
                  className="chat-export-menu"
                  role="menu"
                  aria-label={tr("Export this conversation")}
                  ref={exportMenuListRef}
                  onKeyDown={(event) => {
                    const menu = event.currentTarget;
                    handleMenuNavigation(event, menu, {
                      onClose: () => {
                        setShowExportMenu(false);
                        exportFocusKeyRef.current = "ArrowDown";
                      },
                      trigger: exportTriggerRef.current,
                    });
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setShowExportMenu(false); exportMarkdown(); }}
                  >
                    {tr("Markdown (.md)")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setShowExportMenu(false); exportText(); }}
                  >
                    {tr("Plain text (.txt)")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setShowExportMenu(false); exportHtml(); }}
                  >
                    {tr("Standalone HTML (.html)")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setShowExportMenu(false); exportJson(); }}
                  >
                    JSON (.json)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={exportAllMarkdown}
                  >
                    {tr("All conversations (folder .zip)")}
                  </button>
                </div>
              )}
            </div>
            <button
              className="m3-btn m3-btn-outlined"
              style={{ height: "32px", padding: "0 10px", display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", borderRadius: "var(--md-shape-corner-medium)" }}
              onClick={handleClearChat}
              disabled={messages.length === 0}
            >
              <Trash2 size={14} />
              <span>{tr("Clear")}</span>
            </button>
          </div>
        </div>

        {status.modelsAvailable === false && (
          <div className="chat-models-folder-banner" role="alert">
            <AlertTriangle size={17} />
            <div>
              <strong>Models folder unavailable</strong>
              <span>
                {status.modelsError || "The app/llm-models folder is not available. Reconnect the USB key. Your conversations are safe."}
              </span>
            </div>
          </div>
        )}

        {saveError && (
          <div className="chat-save-error-banner" role="alert" aria-live="assertive">
            <AlertTriangle size={17} />
            <div>
              <strong>{tr("The answer is not saved on the key")}</strong>
              <span>{saveError.code === "ENOSPC"
                ? tr("The disk is full. The previous copy is intact. Free space on the USB key, then try again.")
                : (saveError.message || tr("The disk is full. Free space on the USB key, then try again."))}</span>
              <span>{tr("Your text stays on screen. Nothing already written is lost.")}</span>
            </div>
            <div className="chat-save-error-actions">
              <button type="button" className="m3-btn m3-btn-outlined" onClick={onRetrySave} disabled={!onRetrySave}>
                <RotateCcw size={13} /> {tr("Try again")}
              </button>
              <button type="button" className="chat-save-error-dismiss" onClick={onDismissSaveError} aria-label={tr("Dismiss")} title={tr("Dismiss")}>
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* ─── Per-conversation instructions and settings ─────── */}
        <div className="chat-conversation-settings">
          <button
            type="button"
            className="chat-conversation-settings-toggle"
            onClick={() => setShowChatSettings((value) => !value)}
            aria-expanded={showChatSettings}
            title={tr("System instructions, temperature, reply length and local model for this conversation")}
          >
            <SlidersHorizontal size={14} />
            <span>{tr("Instructions & settings")}</span>
            {chatSettings.systemPrompt.trim() && (
                                    <span className="chat-settings-badge">{tr("Instruction active")}</span>
            )}
            <span className="chat-settings-summary">
              temp {chatSettings.temperature.toFixed(1)} · top_p {chatSettings.topP.toFixed(2)} · {chatSettings.maxTokens.toLocaleString()} tokens
              {!cloudActive && chatSettings.model ? ` · ${chatSettings.model}` : ""}
            </span>
            <ChevronDown size={14} className={`chat-model-select-arrow ${showChatSettings ? "open" : ""}`} style={{ marginLeft: "auto" }} />
          </button>

          {settingsConflict && (
            <div className="chat-settings-conflict" role="alert">
              <AlertTriangle size={15} />
              <div>
                <strong>Settings changed in another tab.</strong>
                <span>Your changes are not saved until you choose which settings to keep.</span>
              </div>
              <button type="button" className="m3-btn m3-btn-outlined" onClick={() => resolveSettingsConflict(true)}>Keep mine</button>
              <button type="button" className="m3-btn m3-btn-tonal" onClick={() => resolveSettingsConflict(false)}>Use other tab</button>
            </div>
          )}

          {showChatSettings && (
            <div className="chat-conversation-settings-panel">
              <div className="chat-settings-grid">
                <div>
                  <label className="chat-settings-label" htmlFor="chat-system-prompt">{tr("Permanent instruction")}</label>
                  <textarea
                    id="chat-system-prompt"
                    className="chat-settings-textarea"
                    value={chatSettings.systemPrompt}
                    onChange={(event) => applyChatSettings({ systemPrompt: event.target.value })}
                    placeholder={tr("Empty by default. Example: Answer in French and keep code unchanged.")}
                    rows={4}
                    maxLength={CHAT_SETTINGS_LIMITS.maxPromptChars}
                  />
                  <div className="chat-settings-help">{tr("Saved with this conversation. It is sent with every message and shown in the export.")}</div>
                  <div className={`chat-settings-help ${chatSettings.systemPrompt.length >= CHAT_SETTINGS_LIMITS.maxPromptChars ? "chat-settings-warn" : ""}`}>
                    {chatSettings.systemPrompt.length.toLocaleString()} / {CHAT_SETTINGS_LIMITS.maxPromptChars.toLocaleString()} {tr("characters saved.")}
                    {chatSettings.systemPrompt.length >= CHAT_SETTINGS_LIMITS.maxPromptChars
                      ? ` ${tr("Limit reached: extra characters are not kept.")}`
                      : ""}
                  </div>

                  <div className="chat-prompt-library">
                    <div className="chat-settings-label"><BookOpen size={13} style={{ verticalAlign: "-2px", marginRight: "5px" }} />Instruction library</div>
                    <div className="chat-prompt-library-row">
                      <select
                        value={selectedPromptId}
                        onChange={(event) => {
                          const id = event.target.value;
                          setSelectedPromptId(id);
                          setPromptName(findPrompt(promptLibrary, id)?.name || "");
                        }}
                        aria-label={tr("Saved instructions")}
                        className="chat-settings-select"
                      >
                        <option value="">Choose a saved instruction…</option>
                        {promptLibrary.map((item) => (
                          <option key={item.id} value={item.id}>{item.name}</option>
                        ))}
                      </select>
                      <button type="button" className="m3-btn m3-btn-tonal" onClick={handleApplyPrompt} disabled={!selectedPromptId}>Apply</button>
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined"
                        onClick={handleRenamePrompt}
                        disabled={!selectedPromptId || !promptName.trim()}
                        title={tr("Rename this instruction")}
                      >
                        <Pencil size={13} /> {tr("Rename")}
                      </button>
                      <button type="button" className="m3-btn m3-btn-outlined chat-settings-danger" onClick={handleDeletePrompt} disabled={!selectedPromptId} title={tr("Delete this instruction")}><Trash2 size={13} /></button>
                    </div>
                    <div className="chat-prompt-library-row">
                      <input
                        className="chat-settings-input"
                        value={promptName}
                        onChange={(event) => setPromptName(event.target.value)}
                        placeholder={tr("Name this instruction")}
                        maxLength={80}
                        aria-label={tr("Instruction name")}
                      />
                      <button type="button" className="m3-btn m3-btn-outlined" onClick={handleSavePrompt}>{tr("Save current")}</button>
                    </div>
                    <div className="chat-prompt-library-actions">
                      <button type="button" className="m3-btn m3-btn-outlined" onClick={handleExportPromptLibrary} disabled={promptLibrary.length === 0}>
                        <Download size={13} /> Export
                      </button>
                      <button type="button" className="m3-btn m3-btn-outlined" onClick={() => promptImportRef.current?.click()}>
                        <Upload size={13} /> Import
                      </button>
                      <input
                        ref={promptImportRef}
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportPromptLibrary}
                        hidden
                      />
                    </div>
                    <div className="chat-settings-help">Reusing a name updates that instruction. The four examples work offline. Export and import use a JSON file.</div>
                  </div>
                </div>

                <div>
                  <div className="chat-settings-label">Reply behaviour</div>
                  <div className="chat-preset-row" role="group" aria-label={tr("Generation presets")}>
                    {GENERATION_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`chat-preset ${currentPresetId === preset.id ? "active" : ""}`}
                        aria-pressed={currentPresetId === preset.id}
                        title={`${tr(preset.description)} ${presetPreview(preset)}`}
                        onClick={() => {
                          const next = applyGenerationPreset(chatSettingsRef.current, preset.id);
                          if (next) applyChatSettings({ temperature: next.temperature, topP: next.topP });
                        }}
                      >
                        <b>{tr(preset.label)}</b>
                        <span>{presetPreview(preset)}</span>
                      </button>
                    ))}
                  </div>
                  <div className="chat-settings-help">
                    {tr("Press one preset to set temperature and top P together. The values above are the preview; changing a slider removes the active mark.")}
                  </div>
                  <div className="chat-settings-field">
                    <div className="chat-settings-field-head">
                      <label htmlFor="chat-temperature">Temperature</label>
                      <span>{chatSettings.temperature.toFixed(1)}</span>
                    </div>
                    <input
                      id="chat-temperature"
                      type="range"
                      min={CHAT_SETTINGS_LIMITS.minTemperature}
                      max={CHAT_SETTINGS_LIMITS.maxTemperature}
                      step="0.1"
                      value={chatSettings.temperature}
                      onChange={(event) => applyChatSettings({ temperature: Number(event.target.value) })}
                    />
                    <div className="chat-settings-help">Low is focused, high is creative. Saved with this conversation.</div>
                  </div>

                  <div className="chat-settings-field">
                    <div className="chat-settings-field-head">
                      <label htmlFor="chat-top-p">Top P</label>
                      <span>{chatSettings.topP.toFixed(2)}</span>
                    </div>
                    <input
                      id="chat-top-p"
                      type="range"
                      min={CHAT_SETTINGS_LIMITS.minTopP}
                      max={CHAT_SETTINGS_LIMITS.maxTopP}
                      step="0.05"
                      value={chatSettings.topP}
                      onChange={(event) => applyChatSettings({ topP: Number(event.target.value) })}
                      aria-describedby="chat-top-p-help"
                    />
                    <div className="chat-settings-help" id="chat-top-p-help">Only the most likely words are considered. 1.00 keeps every word; lower values cut unlikely ones.</div>
                  </div>

                  <div className="chat-settings-field">
                    <div className="chat-settings-field-head">
                      <label htmlFor="chat-max-tokens">Maximum reply length</label>
                      <span>{chatSettings.maxTokens.toLocaleString()} tokens</span>
                    </div>
                    <input
                      id="chat-max-tokens"
                      type="number"
                      min={CHAT_SETTINGS_LIMITS.minMaxTokens}
                      max={CHAT_SETTINGS_LIMITS.maxMaxTokens}
                      step="16"
                      value={chatSettings.maxTokens}
                      onChange={(event) => applyChatSettings({ maxTokens: Number(event.target.value) })}
                      className="chat-settings-input"
                    />
                    <div className="chat-settings-help">The most tokens the answer may use. The model also stops at the context limit.</div>
                  </div>

                  <div className="chat-settings-field">
                    <div className="chat-settings-field-head">
                      <label htmlFor="chat-local-model">Local model</label>
                    </div>
                    <select
                      id="chat-local-model"
                      value={chatSettings.model}
                      onChange={(event) => applyChatSettings({ model: event.target.value })}
                      disabled={cloudActive}
                      className="chat-settings-select"
                    >
                      <option value="">Current loaded model</option>
                      {models.map((model) => (
                        <option key={model.filename} value={model.filename}>{model.filename}</option>
                      ))}
                      {chatSettings.model && !models.some((model) => model.filename === chatSettings.model) && (
                        <option value={chatSettings.model}>{chatSettings.model}</option>
                      )}
                    </select>
                    {cloudActive ? (
                      <div className="chat-settings-help">API chat uses the cloud model above. This local choice is ignored.</div>
                    ) : chatSettings.model && status.settings?.model !== chatSettings.model ? (
                      <div className="chat-settings-help chat-settings-warn">
                        This model is not loaded.{" "}
                        <button type="button" className="chat-settings-link" onClick={() => handleModelChange(chatSettings.model)} disabled={isBusy}>Load it</button>
                      </div>
                    ) : (
                      <div className="chat-settings-help">Saved with this conversation. “Current loaded model” follows the selector above.</div>
                    )}
                  </div>

                  <div className="chat-settings-actions">
                    <button type="button" className="m3-btn m3-btn-outlined" onClick={handleResetChatSettings}>
                      <RotateCcw size={13} /> Reset to defaults
                    </button>
                    {!isDefaultChatSettings(chatSettings) && <span className="chat-settings-help">Defaults: empty instruction, 0.7, 1,024 tokens.</span>}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ─── Messages area ──────────────────────────────────── */}
        <div
          ref={chatMessagesRef}
          className="chat-messages"
          onWheel={() => {
            if (isBusy) followGenerationRef.current = false;
          }}
          onTouchMove={() => {
            if (isBusy) followGenerationRef.current = false;
          }}
        >
          {loadingModel ? (
            <div className="chat-empty" style={{ maxWidth: "480px", margin: "auto", textAlign: "center", padding: "60px 20px" }}>
              <LoaderCircle className="progress-spinner" size={48} style={{ color: "var(--md-sys-color-primary)", marginBottom: "16px" }} />
              <h3 style={{ fontWeight: 600, fontSize: "1.25rem", marginBottom: "8px", color: "var(--md-sys-color-on-surface)" }}>Loading Text Model</h3>
              <code style={{
                display: "block", background: "var(--md-sys-color-surface-variant)",
                color: "var(--md-sys-color-on-surface-variant)", padding: "8px 12px",
                borderRadius: "6px", fontSize: "0.85rem", marginBottom: "20px",
                wordBreak: "break-all", fontFamily: "monospace"
              }}>
                {loadingModel}
              </code>
              <p style={{ fontSize: "0.9rem", color: "var(--md-sys-color-outline)", lineHeight: 1.5, marginBottom: "24px" }}>
                Initializing llama.cpp server and loading the model weights into memory. This can take up to 30 seconds depending on model size and hardware speed.
              </p>
              <button className="m3-btn m3-btn-error" onClick={handleCancelLlmLoad}
                style={{ display: "inline-flex", alignItems: "center", gap: "8px", height: "38px", padding: "0 16px", fontSize: "0.85rem", borderRadius: "var(--md-shape-corner-medium)" }}
              >
                <Square size={14} fill="currentColor" />
                <span>Cancel Load</span>
              </button>
            </div>
          ) : (
            <>
              {messages.length === 0 && (cloudActive || !status.ready) && (
                <ChatStart
                  models={models}
                  selectedModel={selectedModel}
                  status={status}
                  cloud={cloud}
                  cloudKey={cloudKey}
                  cloudKeyRemoved={cloudKeyRemoved}
                  cloudActive={cloudActive}
                  busy={isBusy}
                  onCloudChange={(patch) => setCloud((current) => ({ ...current, ...patch }))}
                  onCloudKeyChange={handleCloudKeyChange}
                  onRemoveCloudKey={removeCloudKey}
                  onLoadModel={handleModelChange}
                  onOpenModels={() => onNavigate?.("models")}
                  onOpenSettings={() => onNavigate?.("settings")}
                  onTestLocal={testLocalModel}
                  onTestCloud={testCloudModel}
                  onUseCloud={() => setCloudActive(true)}
                  onSendFirst={sendFirstMessage}
                  onRefreshModels={refresh}
                />
              )}

              {messages.length === 0 && status.ready && !cloudActive && (
                <div className="chat-empty">
                  <div className="chat-empty-icon">
                    <Bot size={30} />
                  </div>
                  <h3>{tr("Local AI Chat")}</h3>
                  <p>{tr("Your private, offline AI assistant. Choose a GGUF model above and start a conversation — everything stays on your machine.")}</p>
                  {status.ready && (
                    <div className="chat-suggestions">
                      {[
                        { icon: "✍️", text: "Write a professional email to reschedule a meeting" },
                        { icon: "💡", text: "Explain how transformers work in simple terms" },
                        { icon: "🐛", text: "Help me debug this Python code" },
                        { icon: "📋", text: "Summarize the key points of a topic" },
                      ].map((s, i) => (
                        <button
                          key={i}
                          className="chat-suggestion-chip"
                          onClick={() => { setInput(s.text); }}
                        >
                          <span style={{ fontSize: "1rem", flexShrink: 0 }}>{s.icon}</span>
                          <span>{s.text}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {hiddenEarlier > 0 && (
                <div className="chat-window-earlier">
                  <button type="button" onClick={loadEarlierMessages}>
                    <ChevronUp size={15} />
                    Load earlier messages
                    <span>{hiddenEarlier} hidden</span>
                  </button>
                </div>
              )}

              {windowedMessages.items.map((message, windowIndex) => {
                const index = windowedMessages.start + windowIndex;
                const processed = processMessageContent(
                  Array.isArray(message.content) ? "" : (message.content || ""),
                  message.reasoning || "",
                  deepThinkEnabled
                );
                const displayContent = Array.isArray(message.content) ? message.content : processed.content;
                const displayReasoning = processed.reasoning;
                const hasDisplayContent = Array.isArray(displayContent)
                  ? displayContent.length > 0
                  : Boolean(String(displayContent || "").trim());

                return (
                  <div
                    key={`${message.role}-${index}`}
                    ref={(node) => {
                      if (node) messageRefs.current[index] = node;
                      else delete messageRefs.current[index];
                    }}
                    data-message-index={index}
                    className={`chat-message-row ${message.role === "user" ? "user" : "ai"}`}
                  >
                    {/* Avatar */}
                    <div className={`chat-avatar ${message.role === "user" ? "user" : "ai"}`}>
                      {message.role === "user" ? "You" : "AI"}
                    </div>

                    {/* Bubble + stats */}
                    <div className="chat-bubble-wrap">
                      <span className="chat-sender-label">
                        {message.summary ? tr("Context summary") : message.role === "user" ? "You" : (message.generationStats?.cloud || cloudActive) ? "Cloud AI" : "Local AI"}
                      </span>
                      {message.summary && (
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px", fontSize: "0.74rem", fontWeight: 700, color: "var(--md-sys-color-primary)" }}>
                          <BookOpen size={13} />
                          <span>{message.summarizedCount || 0} {message.summarizedCount === 1 ? tr("older message summarized") : tr("older messages summarized")}</span>
                        </div>
                      )}
                      {message.role === "user" && message.replyTo?.excerpt && (
                        <div className="chat-reply-quote" title={message.replyTo.excerpt}>
                          <span><Reply size={11} /> {tr("Reply to")} {message.replyTo.role === "assistant" ? tr("the assistant") : tr("your message")}</span>
                          <p>{message.replyTo.excerpt}</p>
                        </div>
                      )}
                      {message.role === "user" && <AttachmentBadges attachments={message.attachments} />}
                      {message.role === "assistant" && displayReasoning && deepThinkEnabled && (
                        <ThinkingBlock
                          reasoning={displayReasoning}
                          thinkingDuration={message.thinkingDuration}
                          isComplete={!message.generationStats || message.generationStats.status === "complete"}
                        />
                      )}
                      {(hasDisplayContent || message.error) && (
                        <div className={`chat-bubble ${message.error ? "error" : ""}`}>
                          {Array.isArray(displayContent) ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                              {displayContent.map((item, idx) => {
                                if (item.type === "text") return <MarkdownRenderer key={idx} content={item.text} />;
                                if (item.type === "image_url") return (
                                  <img key={idx} src={item.image_url.url} alt="Attached image"
                                    style={{ maxWidth: "240px", maxHeight: "180px", objectFit: "contain", borderRadius: "8px", marginTop: "4px" }}
                                  />
                                );
                                return null;
                              })}
                            </div>
                          ) : (
                            <MarkdownRenderer content={displayContent} />
                          )}
                          {message.generationStats?.status === "streaming" && (
                            <span className="chat-stream-cursor" aria-label={tr("The model is still writing")} />
                          )}
                        </div>
                      )}
                      {message.streamError && (
                        <div className="chat-stream-error" role="alert">
                          {message.streamError}
                        </div>
                      )}
                      {message.role === "assistant" && (message.interrupted === true || message.generationStats?.status === "interrupted") && (
                        <div className="chat-interrupted" role="status">
                          <div>
                            <strong>{(!cloudActive && !status.ready && !status.canAutoReload) ? tr("Local server stopped") : tr("Interrupted here")}</strong>
                            <span>{
                              (!cloudActive && !status.ready && !status.canAutoReload)
                                ? tr("The local server is stopped. Start it again, then retry this answer.")
                                : (hasDisplayContent
                                  ? tr("The server stopped. Your text is kept. Retry or continue when the server is back.")
                                  : tr("The server stopped before any text arrived. Retry this answer."))
                            }</span>
                          </div>
                          <div className="chat-interrupted-actions">
                            <button
                              type="button"
                              className="m3-btn m3-btn-filled"
                              onClick={() => handleRetryInterrupted(index)}
                              disabled={isBusy || (!cloudActive && !status.ready && !status.canAutoReload)}
                            >
                              <RotateCcw size={13} /> {tr("Retry")}
                            </button>
                            {hasDisplayContent && (
                              <button
                                type="button"
                                className="m3-btn m3-btn-outlined"
                                onClick={() => handleContinueInterrupted(index)}
                                disabled={isBusy || (!cloudActive && !status.ready && !status.canAutoReload)}
                              >
                                {tr("Continue")}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      {message.role === "assistant" && Array.isArray(message.webSources) && message.webSources.length > 0 && (
                        <div style={{
                          marginTop: "8px",
                          padding: "10px 12px",
                          border: "1px solid var(--border-color)",
                          borderRadius: "8px",
                          background: "var(--md-sys-color-surface-container)",
                          fontSize: "0.8rem",
                        }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, marginBottom: "6px" }}>
                            <Globe2 size={13} />
                            <span>Sources</span>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                            {message.webSources.map((source, sourceIndex) => (
                              <a
                                key={`${source.url}-${sourceIndex}`}
                                href={source.url}
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: "var(--md-sys-color-primary)", textDecoration: "none", overflowWrap: "anywhere" }}
                              >
                                [{source.index || sourceIndex + 1}] {source.title || source.url}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Generation stats pill */}
                      {message.role === "assistant" && message.generationStats && !message.error && (
                        <>
                          {message.generationStats.truncated && (
                            <div className="chat-generation-warning">
                              Response reached the token limit. Ask "continue" or switch Max Response Tokens to Manual for a larger cap.
                            </div>
                          )}
                          <div className={`chat-generation-stats ${message.generationStats.status}`}>
                          {message.generationStats.status === "starting" ? (
                            <><LoaderCircle size={11} className="progress-spinner" /> {message.generationStats.web ? "Searching web..." : message.generationStats.vision ? "Processing image..." : "Waiting for first token..."}</>
                          ) : message.generationStats.status === "streaming" ? (
                            <><span style={{ opacity: 0.7 }}>⚡</span> {Number(message.generationStats.tokensPerSecond || 0).toFixed(1)} tok/s{validFirstTokenMs(message.generationStats.firstTokenMs) !== null && <> <span style={{ opacity: 0.92 }}>•</span> {tr("First token")} {formatDurationMs(message.generationStats.firstTokenMs)}</>}{Number(message.generationStats.seconds) > 0 && <> <span style={{ opacity: 0.92 }}>•</span> {formatGenerationTime(message.generationStats.seconds)}</>}</>
                          ) : message.generationStats.status === "stopped" ? (
                            <>{tr("Stopped")} <span style={{ opacity: 0.92 }}>•</span> {message.generationStats.tokens} tokens{Number(message.generationStats.tokensPerSecond) > 0 && <> <span style={{ opacity: 0.92 }}>•</span> {Number(message.generationStats.tokensPerSecond).toFixed(1)} tok/s</>}{validFirstTokenMs(message.generationStats.firstTokenMs) !== null && <> <span style={{ opacity: 0.92 }}>•</span> {tr("First token")} {formatDurationMs(message.generationStats.firstTokenMs)}</>}</>
                          ) : message.generationStats.status === "interrupted" ? (
                            <>{tr("Interrupted")} <span style={{ opacity: 0.92 }}>•</span> {message.generationStats.tokens} tokens{Number(message.generationStats.seconds) > 0 && <> <span style={{ opacity: 0.92 }}>•</span> {formatGenerationTime(message.generationStats.seconds)}</>}</>
                          ) : message.generationStats.status === "error" ? (
                            <>Incomplete <span style={{ opacity: 0.92 }}>•</span> {message.generationStats.tokens} tokens</>
                          ) : (
                            <>{tr("Completed")} <span style={{ opacity: 0.92 }}>•</span> {message.generationStats.tokens} tokens{Number(message.generationStats.tokensPerSecond) > 0 && <> <span style={{ opacity: 0.92 }}>•</span> {Number(message.generationStats.tokensPerSecond).toFixed(1)} tok/s</>}{validFirstTokenMs(message.generationStats.firstTokenMs) !== null && <> <span style={{ opacity: 0.92 }}>•</span> {tr("First token")} {formatDurationMs(message.generationStats.firstTokenMs)}</>} <span style={{ opacity: 0.92 }}>•</span> {formatGenerationTime(message.generationStats.seconds)}</>
                          )}
                          </div>
                        </>
                      )}
                      {hasDisplayContent && !(message.role === "assistant" && message.generationStats?.status === "streaming") && (
                        <div className="chat-message-actions">
                          <CopyMessageButton
                            text={messageText(message)}
                            onError={(err) => showAlert?.({ title: tr("Copy failed"), message: err.message || String(err), danger: true })}
                          />
                          {message.role === "user" && canEditMessage(message) && !isBusy && (
                            <button
                              type="button"
                              className="chat-copy-btn"
                              onClick={() => beginEditMessage(index)}
                              title={tr("Edit this message and send it again")}
                            >
                              <Pencil size={12} />
                              <span>{tr("Edit")}</span>
                            </button>
                          )}
                          {message.role === "assistant" && !message.summary && !isBusy && regenerationPlan(messages, index) && (
                            <button
                              type="button"
                              className="chat-copy-btn"
                              onClick={() => handleRegenerate(index)}
                              title={tr("Generate this answer again")}
                            >
                              <RotateCcw size={12} />
                              <span>{tr("Regenerate")}</span>
                            </button>
                          )}
                        </div>
                      )}
                      {message.role === "assistant" && Array.isArray(message.previousVersions) && message.previousVersions.length > 0 && (
                        <details className="chat-answer-history">
                          <summary>
                            {message.previousVersions.length} {message.previousVersions.length === 1 ? tr("older answer") : tr("older answers")}
                          </summary>
                          {message.previousVersions.map((version, versionIndex) => {
                            const params = version.chatSettings || {};
                            return (
                              <div className="chat-answer-history-row" key={`${version.at || versionIndex}-${versionIndex}`}>
                                <div className="chat-answer-history-body">
                                  <div className="chat-answer-history-meta">
                                    <b>{tr("Version")} {versionIndex + 1}</b>
                                    <span>{version.model || tr("Model not recorded")}</span>
                                    {Number.isFinite(Number(params.temperature)) && <span>temp {Number(params.temperature).toFixed(2)}</span>}
                                    {Number.isFinite(Number(params.topP)) && <span>top_p {Number(params.topP).toFixed(2)}</span>}
                                    {Number.isFinite(Number(params.maxTokens)) && <span>{Number(params.maxTokens).toLocaleString()} tokens</span>}
                                  </div>
                                  <div className="chat-answer-history-text">{String(version.content || "").slice(0, 240)}</div>
                                </div>
                                <button
                                  type="button"
                                  className="m3-btn m3-btn-outlined chat-compare-open"
                                  onClick={() => { setAnswerSavedNotice(""); setCompareState({ index, versionIndex }); }}
                                >
                                  <Columns2 size={13} /> {tr("Compare")}
                                </button>
                              </div>
                            );
                          })}
                        </details>
                      )}
                      {message.role === "user" && Array.isArray(message.editHistory) && message.editHistory.length > 0 && (
                        <details className="chat-edit-history">
                          <summary>{message.editHistory.length} {message.editHistory.length === 1 ? tr("older version") : tr("older versions")}</summary>
                          {message.editHistory.map((revision, revisionIndex) => (
                            <div className="chat-edit-history-row" key={`${revision.at || revisionIndex}-${revisionIndex}`}>
                              <div>
                                <b>{tr("You wrote:")}</b> {String(revision.text || "").slice(0, 180)}
                                {revision.answer && <div className="chat-edit-history-answer"><b>{tr("Old answer:")}</b> {String(revision.answer).slice(0, 220)}</div>}
                              </div>
                              <button type="button" className="m3-btn m3-btn-outlined" onClick={() => restoreEditVersion(index, revisionIndex)} disabled={isBusy}>
                                {tr("Restore")}
                              </button>
                            </div>
                          ))}
                        </details>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
          <div ref={bottomRef} />
        </div>

        {/* ─── Composer ───────────────────────────────────────── */}
        <div className="chat-composer">
          {isLiveGeneration && (
            <div className="chat-live-indicator" role="status" aria-live="polite">
              <LoaderCircle size={14} className="progress-spinner" />
              <span>{generationStatusText({
                status: lastChatMessage?.generationStats?.status,
                tokens: liveTokens,
                elapsedSeconds: generationElapsed,
              })}</span>
              <button type="button" className="chat-live-stop" onClick={handleStopGeneration} title={tr("Stop the answer now")}>
                <Square size={11} fill="currentColor" /> {tr("Stop")}
              </button>
            </div>
          )}
          {editingIndex !== null && (
            <div className="chat-edit-banner" role="status">
              <Pencil size={13} />
              <span>Editing your message. The next answer starts from here; later messages are removed.</span>
              <button type="button" onClick={cancelEditMessage}>Cancel</button>
            </div>
          )}
          {/* Attachment previews */}
          {attachmentReading && (
            <div style={{ display: "flex", alignItems: "center", gap: "7px", paddingBottom: "8px", fontSize: "0.78rem", color: "var(--md-sys-color-outline)" }}>
              <LoaderCircle size={13} className="progress-spinner" /> Reading files on this machine…
            </div>
          )}
          {attachments.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", paddingBottom: "10px" }}>
              {attachments.map((att) => (
                <div key={att.id} style={{
                  position: "relative", display: "flex", alignItems: "center", gap: "6px",
                  padding: "6px 28px 6px 8px",
                  background: "var(--md-sys-color-surface-variant)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "8px", fontSize: "0.8rem", maxWidth: "200px"
                }}>
                  {att.type === "image" ? (
                    <img src={att.dataUrl} alt={att.name} style={{ width: "24px", height: "24px", objectFit: "cover", borderRadius: "3px" }} />
                  ) : (
                    <FileText size={14} style={{ flexShrink: 0 }} />
                  )}
                  <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "var(--md-sys-color-on-surface-variant)" }} title={att.name}>
                    {att.name}
                  </span>
                  {att.truncated && (
                    <span style={{ color: "var(--md-sys-color-error)", fontSize: "0.68rem", fontWeight: 700, flexShrink: 0 }}>truncated</span>
                  )}
                  <button
                    onClick={() => setAttachments(prev => prev.filter(item => item.id !== att.id))}
                    style={{
                      position: "absolute", right: "4px", top: "50%", transform: "translateY(-50%)",
                      background: "none", border: "none", color: "var(--md-sys-color-error)",
                      cursor: "pointer", padding: "2px", display: "flex", alignItems: "center", justifyContent: "center"
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {status.ready && !cloudActive && contextNearlyFull && messages.length > 1 && !justSummarized && activeConversationId && !(
            contextSummaryBaseline?.id === activeConversationId
            && draftTotalTokens <= contextSummaryBaseline.tokens + 64
          ) && (
            <div role="status" style={{
              display: "flex", alignItems: "flex-start", gap: "10px", marginBottom: "8px", flexWrap: "wrap",
              padding: "9px 11px", borderRadius: "9px", fontSize: "0.78rem", lineHeight: 1.4,
              background: "var(--md-sys-color-secondary-container)", color: "var(--md-sys-color-on-secondary-container)",
            }}>
              <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                <strong>{tr("Context nearly full")}</strong>
                <div>
                  {draftTotalTokens.toLocaleString()} / {modelContextLimit.toLocaleString()} tokens.{" "}
                  {tr("The oldest messages can be summarized into one visible summary. Recent messages stay.")}
                </div>
              </div>
              <button
                type="button"
                className="m3-btn m3-btn-filled"
                onClick={handleSummarizeContext}
                disabled={summarizingContext || isBusy}
                style={{ height: 32, display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" }}
              >
                {summarizingContext ? <LoaderCircle size={14} className="progress-spinner" /> : <BookOpen size={14} />}
                {summarizingContext ? tr("Summarizing…") : tr("Summarize old messages")}
              </button>
            </div>
          )}

          {contextNotice && (
            <div role="status" style={{
              display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px",
              padding: "7px 10px", borderRadius: "8px", fontSize: "0.76rem",
              background: "var(--md-sys-color-success-container, var(--md-sys-color-surface-variant))",
              color: "var(--md-sys-color-on-surface)",
            }}>
              <Check size={14} />
              <span style={{ flex: 1 }}>{contextNotice}</span>
              <button type="button" onClick={() => setContextNotice("")} aria-label={tr("Dismiss")} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", display: "flex" }}>
                <X size={14} />
              </button>
            </div>
          )}

          {draftOverContext && (
            <div role="alert" style={{
              display: "flex", alignItems: "flex-start", gap: "8px", marginBottom: "8px",
              padding: "7px 10px", borderRadius: "8px", fontSize: "0.76rem", lineHeight: 1.35,
              background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)",
            }}>
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {tr("This message needs about")} <b>{draftTotalTokens.toLocaleString()} tokens</b>, {tr("but the loaded model accepts")} <b>{modelContextLimit.toLocaleString()}</b>. {tr("Remove a file or shorten the text before sending.")}
              </span>
            </div>
          )}

          {replyContext && replyContext.conversationId === activeConversationId && (
            <div className="chat-reply-context" role="status">
              <div className="chat-reply-context-body">
                <span className="chat-reply-context-label"><Reply size={12} /> {tr("Reply to this message")} · {replyContext.role === "assistant" ? tr("the assistant") : tr("your message")}</span>
                <p>{replyContext.excerpt}</p>
              </div>
              <button type="button" className="chat-reply-context-close" onClick={() => setReplyContext(null)} aria-label={tr("Cancel reply")} title={tr("Cancel reply")}>
                <X size={15} />
              </button>
            </div>
          )}

          {/* Input container with vertical layout */}
          <div className="chat-composer-inner">
            <div className="chat-composer-textarea-container">
              <textarea
                ref={textareaRef}
                className="chat-composer-textarea"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent?.isComposing) return;
                  if (event.key === "Escape") {
                    const action = composerEscapeAction({ draft: input, busy: isBusy, editing: editingIndex !== null });
                    if (action === "clear" || action === "edit-cancel") {
                      event.preventDefault();
                      event.stopPropagation();
                      clearComposer();
                    }
                    return;
                  }
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={editingIndex !== null ? tr("Edit your message, then press Enter...") : cloudActive ? tr("Message the API model... (Shift+Enter for new line)") : status.ready ? tr("Message your local model... (Shift+Enter for new line)") : tr("Type your first message - the studio will help you choose a model...")}
                disabled={isBusy}
                rows={1}
              />
            </div>

            <div className="chat-composer-meta">
              <span className="chat-composer-token-count" title={tr("Estimated from the current draft and its files. About 4 characters per token.")}>
                ≈ {draftMessageTokens.toLocaleString()} {tr("tokens")}
              </span>
              {composerClearVisible({ draft: input, busy: isBusy }) && (
                <button
                  type="button"
                  className="chat-composer-clear-btn"
                  onClick={clearComposer}
                  title={tr("Clear the field (Esc)")}
                  aria-label={`${tr("Clear")} Esc — ${tr("Clear the field")}`}
                >
                  <X size={12} /> <span>{tr("Clear")}</span> <kbd>Esc</kbd>
                </button>
              )}
            </div>

            <div className="chat-composer-toolbar">
              <div className="chat-composer-toolbar-left">
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: "none" }}
                  multiple
                  accept=".txt,.md,.markdown,.json,.jsonl,.csv,.tsv,.log,.py,.js,.jsx,.mjs,.cjs,.ts,.tsx,.c,.h,.cpp,.cc,.hpp,.cs,.java,.kt,.go,.rs,.rb,.php,.swift,.lua,.sh,.bash,.zsh,.bat,.ps1,.sql,.html,.css,.scss,.xml,.yaml,.yml,.toml,.ini,.conf,.vue,.svelte,.pdf,application/pdf,image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                />
                <button
                  className="chat-composer-attach-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isBusy || cloudActive || attachmentReading}
                  title={cloudActive ? "Cloud chat is text only" : attachmentReading ? "Reading files…" : "Attach text, code or PDF files (max 5 · 10 MB each · 25 MB total)"}
                >
                  {attachmentReading ? <LoaderCircle size={17} className="progress-spinner" /> : <Paperclip size={17} />}
                </button>
                {pluginGate("webSearch") && (
                <button
                  className={`chat-composer-deepthink-btn web-search-btn ${useWebSearch ? "active" : ""}`}
                  onClick={() => setUseWebSearch((value) => !value)}
                  disabled={!status.ready || isBusy || cloudActive}
                  title={useWebSearch ? "Disable web search" : "Enable web search"}
                >
                  <Globe2 size={14} />
                  <span>Web</span>
                </button>
                )}

                {pluginGate("voiceChat") && (
                <>
                <button
                  className={`chat-composer-deepthink-btn ${listening ? "active" : ""}`}
                  onClick={toggleListening}
                  disabled={isBusy}
                  style={{ color: listening ? "#e53935" : undefined, borderColor: listening ? "#e53935" : undefined }}
                  title={listening ? "Stop listening" : "Voice input (speak into your microphone)"}
                >
                  {listening ? <Square size={13} fill="currentColor" /> : <Mic size={14} />}
                  <span>{listening ? tr("Listening…") : tr("Voice")}</span>
                </button>

                <select
                  value={speechLang}
                  onChange={(e) => setSpeechLang(e.target.value)}
                  disabled={listening}
                  className="chat-composer-deepthink-btn"
                  style={{ fontSize: 12, border: "1px solid var(--md-sys-color-outline-variant)", background: "var(--md-sys-color-surface-variant)", color: "var(--md-sys-color-on-surface)", borderRadius: 8, padding: "6px 8px", cursor: "pointer" }}
                  title={tr("Voice input + reply language")}
                >
                  <option value="en-US">EN</option>
                  <option value="fr-FR">FR</option>
                  <option value="es-ES">ES</option>
                  <option value="de-DE">DE</option>
                  <option value="it-IT">IT</option>
                  <option value="pt-PT">PT</option>
                  <option value="ja-JP">JA</option>
                  <option value="zh-CN">ZH</option>
                  <option value="ko-KR">KO</option>
                  <option value="hi-IN">HI</option>
                </select>

                <button
                  className={`chat-composer-deepthink-btn ${voiceReply ? "active" : ""}`}
                  onClick={() => {
                    const next = !voiceReply;
                    setVoiceReply(next);
                    try { localStorage.setItem("voiceReply", next ? "1" : "0"); } catch (_) {}
                  }}
                  disabled={isBusy}
                  title={voiceReply ? "Reply aloud: ON (voice chat mode)" : "Reply aloud: OFF — enable voice chat mode"}
                >
                  <Volume2 size={14} />
                  <span>{voiceReply ? "Talk" : "Speak"}</span>
                </button>
                </>
                )}

                {status.ready && supportsThinking && pluginGate("deepThink") && (
                  <button
                    className={`chat-composer-deepthink-btn deepthink-btn ${deepThinkEnabled ? "active" : ""}`}
                    onClick={handleThinkingToggle}
                    title={deepThinkEnabled ? "Disable DeepThink reasoning" : "Enable DeepThink reasoning"}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={deepThinkEnabled ? "rotate-anim" : ""}>
                      <circle cx="12" cy="12" r="3" />
                      <ellipse cx="12" cy="12" rx="3" ry="9" />
                      <ellipse cx="12" cy="12" rx="9" ry="3" />
                    </svg>
                    <span>DeepThink</span>
                  </button>
                )}
              </div>

              <div className="chat-composer-toolbar-right">
                {isBusy && (status.ready || cloudActive) ? (
                  <button className="chat-composer-stop-btn" onClick={handleStopGeneration} title={tr("Stop generation")} aria-label={tr("Stop generation")}>
                    <Square size={15} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    className="chat-composer-send-btn"
                    onClick={handleSend}
                    disabled={(!input.trim() && attachments.length === 0) || isBusy || attachmentReading}
                    title={tr("Send message")}
                    aria-label={tr("Send message")}
                  >
                    <Send size={17} />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="chat-composer-hint" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "6px", fontSize: "0.67rem", color: "var(--md-sys-color-outline)", paddingTop: "5px" }}>
            <span>Enter sends · Shift+Enter new line · Ctrl+K search · Esc stops or clears the draft · Files: max {ATTACHMENT_LIMITS.maxFiles} · {formatAttachmentBytes(ATTACHMENT_LIMITS.maxFileBytes)} each · {formatAttachmentBytes(ATTACHMENT_LIMITS.maxTotalBytes)} total</span>
            {status.ready && (
              <span
                style={{ fontWeight: 700, color: draftOverContext ? "var(--md-sys-color-error)" : contextNearlyFull ? "#b26a00" : "var(--md-sys-color-outline)" }}
                title={tr("Estimated from the draft, the files, the system prompt and the conversation. About 4 characters per token.")}
              >
                {draftTotalTokens.toLocaleString()} / {modelContextLimit.toLocaleString()} tokens
              </span>
            )}
          </div>
        </div>
      </section>
      {showConversationPanel && (
        <ConversationPanel
          conversations={conversations}
          onPin={onPinConversation}
          activeConversationId={activeConversationId}
          busy={isBusy}
          onClose={() => setShowConversationPanel(false)}
          onNew={() => {
            setShowConversationPanel(false);
            handleNewChat();
          }}
          onOpen={(id, target) => {
            setShowConversationPanel(false);
            setActiveConversationId(id);
            if (target && target.messageIndex != null) {
              setJumpTarget({ id, messageIndex: target.messageIndex, query: target.query || "" });
            }
          }}
          onReply={(id, messageIndex) => {
            const conversation = conversations.find((item) => item.id === id);
            const context = conversation ? buildReplyContext(conversation, messageIndex) : null;
            setShowConversationPanel(false);
            setActiveConversationId(id);
            setJumpTarget({ id, messageIndex, query: "" });
            if (context) {
              setReplyContext(context);
              setTimeout(() => textareaRef.current?.focus(), 90);
            } else {
              showAlert?.({ title: tr("Reply unavailable"), message: tr("This message has no text to use as context."), danger: true });
            }
          }}
          onRename={onRenameConversation}
          onImport={(imported) => {
            if (!imported || !Array.isArray(imported.messages) || imported.messages.length === 0) return;
            const id = `chat_${Date.now()}`;
            const title = imported.title || "Conversation";
            const importedSettings = imported.chatSettings ? sanitizeChatSettings(imported.chatSettings) : null;
            saveConversationState(id, imported.messages, imported.model || "", title, importedSettings);
            setActiveConversationId(id);
            setReplyContext(null);
            setJumpTarget(null);
            showAlert?.({
              title: tr("Conversation imported"),
              message: `${title} · ${imported.messages.length} ${imported.messages.length === 1 ? tr("message") : tr("messages")}`,
            });
          }}
          onExport={exportSavedConversation}
          onExportAll={exportAllMarkdownFile}
          onCopy={copySavedConversation}
          onArchive={onArchiveConversation}
          onTag={onTagConversation}
          onDelete={onDeleteConversation}
          onClearAll={onClearConversations}
          onCleanupChanged={handleCleanupChanged}
          showConfirm={showConfirm}
          showAlert={showAlert}
        />
      )}
      <GuidedModels
        open={guidedOpen}
        onClose={() => setGuidedOpen(false)}
        onLoad={handleModelChange}
        onDownload={handleGuidedDownload}
        onOpenModels={() => { setGuidedOpen(false); onNavigate?.("models"); }}
        showAlert={showAlert}
      />
      {showModelCompare && (
        <ModelCompareDialog
          models={models}
          currentModel={status.settings?.model || selectedModel}
          initialQuestion={input.trim() || (() => { const last = [...messages].reverse().find((message) => message.role === "user")?.content; return typeof last === "string" ? last : ""; })()}
          onClose={() => { setShowModelCompare(false); refresh().catch(() => {}); }}
          onKeep={handleKeepComparedAnswer}
        />
      )}
      {compareState && (() => {
        const savedView = compareState.saved || null;
        let columns = [];
        if (savedView) {
          columns = (savedView.columns || []).map((column) => ({
            key: column.key,
            label: tr(column.key === "previous" ? "Older answer" : "Current answer"),
            version: column,
            keepIndex: null,
          }));
        } else {
          const message = messages[compareState.index];
          const previous = message?.previousVersions?.[compareState.versionIndex];
          const current = message
            ? answerSnapshot(message, { model: conversationModel, chatSettings: chatSettingsRef.current })
            : null;
          if (!previous || !current) return null;
          columns = [
            { key: "previous", label: tr("Older answer"), version: previous, keepIndex: compareState.versionIndex },
            { key: "current", label: tr("Current answer"), version: current, keepIndex: message.previousVersions.length },
          ];
        }
        if (columns.length === 0) return null;
        const savedAnswerLabel = (entry) => {
          const models = (entry.columns || []).map((column) => column.model).filter(Boolean);
          const when = savedComparisonDate(entry.savedAt);
          return `${models.join(" vs ") || tr("Answers")}${when ? ` · ${when}` : ""}`;
        };
        return (
          <div
            className="app-dialog-backdrop chat-compare-backdrop"
            role="presentation"
            onMouseDown={(event) => { if (event.target === event.currentTarget) setCompareState(null); }}
          >
            <div className="app-dialog chat-compare-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-compare-title">
              <div className="chat-compare-head">
                <h3 id="chat-compare-title">{tr("Compare answers")}</h3>
                <button type="button" className="chat-compare-close" onClick={() => setCompareState(null)} aria-label={tr("Close comparison")}>
                  <X size={16} />
                </button>
              </div>
              <div className="chat-compare-saved">
                <label className="chat-compare-saved-pick">
                  <span><FolderOpen size={13} /> {tr("Saved comparisons")}</span>
                  <select
                    value={compareState.savedId || ""}
                    onChange={(event) => loadAnswerComparison(event.target.value)}
                    aria-label={tr("Saved comparisons")}
                  >
                    <option value="">{answerSavedList.length > 0 ? tr("Choose a saved comparison…") : tr("No saved comparison yet")}</option>
                    {answerSavedList.map((entry) => (
                      <option key={entry.id} value={entry.id}>{savedAnswerLabel(entry)}</option>
                    ))}
                  </select>
                </label>
                {!savedView && (
                  <button type="button" className="m3-btn m3-btn-outlined" onClick={saveAnswerComparison}>
                    <Save size={13} /> {tr("Save comparison")}
                  </button>
                )}
                {compareState.savedId && (
                  <button
                    type="button"
                    className="m3-btn m3-btn-outlined chat-compare-delete"
                    onClick={deleteAnswerComparison}
                    aria-label={tr("Delete saved comparison")}
                    title={tr("Delete saved comparison")}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              {answerSavedNotice && <div className="chat-compare-saved-note" role="status">{answerSavedNotice}</div>}
              <div className="chat-compare-grid">
                {columns.map((column, columnIndex) => {
                  const params = column.version.chatSettings || {};
                  const headingId = `chat-compare-answer-${column.key}-${columnIndex}`;
                  return (
                    <section className="chat-compare-column" key={column.key} aria-labelledby={headingId}>
                      <header>
                        <h4 id={headingId}>{column.label}</h4>
                        <div className="chat-compare-meta">
                          <span>{column.version.model || tr("Model not recorded")}</span>
                          {Number.isFinite(Number(params.temperature)) && <span>temp {Number(params.temperature).toFixed(2)}</span>}
                          {Number.isFinite(Number(params.topP)) && <span>top_p {Number(params.topP).toFixed(2)}</span>}
                          {Number.isFinite(Number(params.maxTokens)) && <span>{Number(params.maxTokens).toLocaleString()} tokens</span>}
                          {Number.isFinite(Number(column.version.generationStats?.tokens)) && <span>{Number(column.version.generationStats.tokens).toLocaleString()} used</span>}
                        </div>
                      </header>
                      <div className="chat-compare-text" role="region" aria-labelledby={headingId} tabIndex={0}>{String(column.version.content || "")}</div>
                      {column.keepIndex !== null && (
                        <button
                          type="button"
                          className="m3-btn m3-btn-filled chat-compare-keep"
                          aria-label={`${tr("Keep this one")}: ${column.label}`}
                          onClick={() => handleKeepAnswerVersion(column.keepIndex)}
                        >
                          <Check size={14} /> {tr("Keep this one")}
                        </button>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
function parseInlineMarkdown(text) {
  const regex = /(\*\*.*?\*\*|`.*?`|\*.*?\*|\[.*?\]\(.*?\))/g;
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={idx} style={{ fontWeight: 700 }}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={idx} style={{ 
        fontFamily: "monospace", 
        background: "var(--md-sys-color-surface-variant)", 
        padding: "2px 4px", 
        borderRadius: "4px",
        fontSize: "0.85rem"
      }}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={idx} style={{ fontStyle: "italic" }}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith("[") && part.includes("](") && part.endsWith(")")) {
      const match = part.match(/\[(.*?)\]\((.*?)\)/);
      if (match) {
        return (
          <a key={idx} href={match[2]} target="_blank" rel="noopener noreferrer" style={{ color: "var(--md-sys-color-primary)", textDecoration: "underline" }}>
            {match[1]}
          </a>
        );
      }
    }
    return part;
  });
}

function CodeBlock({ language = "", code = "" }) {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef(null);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  const handleCopy = async () => {
    const ok = await copyText(code);
    if (!ok) return;
    setCopied(true);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="code-block">
      <div className="code-block-head">
        <span className="code-block-lang">{language || tr("Code")}</span>
        <button
          type="button"
          className={`code-copy ${copied ? "copied" : ""}`}
          onClick={handleCopy}
          aria-label={tr("Copy this code block")}
          title={tr("Copy this code block")}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span aria-live="polite">{copied ? tr("Copied") : tr("Copy")}</span>
        </button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}

export function MarkdownRenderer({ content }) {
  if (typeof content !== 'string') return null;

  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="markdown-body" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {parts.map((part, index) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const match = part.match(/```(\w*)\n([\s\S]*?)```/);
          const lang = match ? match[1] : "";
          // Keep every space and internal blank line. Only the newline that
          // sits just before the closing fence is removed.
          const code = (match ? match[2] : part.slice(3, -3)).replace(/\r?\n$/, "");
          return <CodeBlock key={index} language={lang} code={code} />;
        } else {
          const rawLines = part.split(/\r?\n/);
          const blocks = [];
          let currentBlock = null;

          for (let i = 0; i < rawLines.length; i++) {
            const line = rawLines[i];
            const trimmed = line.trim();

            if (trimmed.startsWith("### ")) {
              if (currentBlock) { blocks.push(currentBlock); currentBlock = null; }
              blocks.push({ type: "h4", content: trimmed.slice(4) });
            } else if (trimmed.startsWith("## ")) {
              if (currentBlock) { blocks.push(currentBlock); currentBlock = null; }
              blocks.push({ type: "h3", content: trimmed.slice(3) });
            } else if (trimmed.startsWith("# ")) {
              if (currentBlock) { blocks.push(currentBlock); currentBlock = null; }
              blocks.push({ type: "h2", content: trimmed.slice(2) });
            } else if (trimmed.startsWith("* ") || trimmed.startsWith("- ")) {
              const itemContent = trimmed.slice(2);
              if (currentBlock && currentBlock.type === "ul") {
                currentBlock.items.push(itemContent);
              } else {
                if (currentBlock) { blocks.push(currentBlock); }
                currentBlock = { type: "ul", items: [itemContent] };
              }
            } else {
              const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
              if (numMatch) {
                const itemContent = numMatch[2];
                if (currentBlock && currentBlock.type === "ol") {
                  currentBlock.items.push(itemContent);
                } else {
                  if (currentBlock) { blocks.push(currentBlock); }
                  currentBlock = { type: "ol", items: [itemContent] };
                }
              } else if (trimmed === "") {
                if (currentBlock) { blocks.push(currentBlock); currentBlock = null; }
                blocks.push({ type: "spacer" });
              } else {
                if (currentBlock && currentBlock.type === "p") {
                  currentBlock.lines.push(line);
                } else {
                  if (currentBlock) { blocks.push(currentBlock); }
                  currentBlock = { type: "p", lines: [line] };
                }
              }
            }
          }
          if (currentBlock) {
            blocks.push(currentBlock);
          }

          return blocks.map((block, blockIdx) => {
            switch (block.type) {
              case "h4":
                return <h4 key={blockIdx} style={{ fontSize: "1.05rem", fontWeight: 700, margin: "10px 0 4px 0", color: "var(--md-sys-color-primary)" }}>{parseInlineMarkdown(block.content)}</h4>;
              case "h3":
                return <h3 key={blockIdx} style={{ fontSize: "1.2rem", fontWeight: 700, margin: "14px 0 6px 0", color: "var(--md-sys-color-primary)" }}>{parseInlineMarkdown(block.content)}</h3>;
              case "h2":
                return <h2 key={blockIdx} style={{ fontSize: "1.35rem", fontWeight: 700, margin: "18px 0 8px 0", color: "var(--md-sys-color-primary)" }}>{parseInlineMarkdown(block.content)}</h2>;
              case "ul":
                return (
                  <ul key={blockIdx} style={{ margin: "6px 0 6px 24px", padding: 0, listStyleType: "disc", display: "block" }}>
                    {block.items.map((item, itemIdx) => (
                      <li key={itemIdx} style={{ fontSize: "0.9rem", lineHeight: 1.5, marginBottom: "4px", display: "list-item" }}>{parseInlineMarkdown(item)}</li>
                    ))}
                  </ul>
                );
              case "ol":
                return (
                  <ol key={blockIdx} style={{ margin: "6px 0 6px 24px", padding: 0, listStyleType: "decimal", display: "block" }}>
                    {block.items.map((item, itemIdx) => (
                      <li key={itemIdx} style={{ fontSize: "0.9rem", lineHeight: 1.5, marginBottom: "4px", display: "list-item" }}>{parseInlineMarkdown(item)}</li>
                    ))}
                  </ol>
                );
              case "spacer":
                return <div key={blockIdx} style={{ height: "6px" }} />;
              case "p":
                return <p key={blockIdx} style={{ margin: "2px 0", fontSize: "0.9rem", lineHeight: 1.5 }}>{parseInlineMarkdown(block.lines.join(" "))}</p>;
              default:
                return null;
            }
          });
        }
      })}
    </div>
  );
}

export default TextChat;
