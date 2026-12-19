/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A conversation drawer that works on a desktop and on a phone. It is rendered
 * inside Text Chat so the phone does not need the off-canvas sidebar.
 *
 * Search reads every saved message on the server (case and accents ignored),
 * shows the words around the match, and opens the conversation at that message.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  LoaderCircle,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Tag,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import {
  filterSearchResults,
  normalizeSearchResultRole,
  normalizeSearchResultType,
  normalizeSearchText,
  searchConversations as searchConversationsLocally,
} from "../utils/conversationSearch.mjs";
import { CONVERSATION_IMPORT_LIMIT_BYTES, parseConversationMarkdown } from "../utils/conversationImport.mjs";
import {
  applyImportInstruction,
  EXPORT_IMPORT_INSTRUCTION_MAX,
  readExportImportInstruction,
  sanitizeExportImportInstruction,
  writeExportImportInstruction,
} from "../utils/exportImportInstruction.mjs";
import {
  conversationModels,
  conversationSizeBytes,
  filterConversationRows,
  formatConversationSize,
  normalizeConversationSort,
  sortConversationRows,
} from "../utils/conversationSort.mjs";
import {
  deleteConversationCleanup,
  getConversationCleanupCandidates,
  searchLlmConversations,
  undoConversationCleanup,
} from "../services/api";
import {
  addConversationTag,
  collectConversationTags,
  filterConversationsByTag,
  MAX_CONVERSATION_TAGS,
  MAX_TAG_CHARS,
  removeConversationTag,
  sanitizeConversationTags,
} from "../utils/conversationTags.mjs";
import { tr } from "../i18n";
import { trapFocus } from "../utils/focusTrap.mjs";
import { focusMenuItem, handleMenuNavigation, menuOpenIndex } from "../utils/menuKeys.mjs";

function formatWhen(timestamp) {
  const value = Number(timestamp) || 0;
  if (!value) return tr("No date");
  const date = new Date(value);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  try {
    return sameDay
      ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric" });
  } catch (_) {
    return date.toISOString().slice(0, 10);
  }
}

function modelLabel(model) {
  const value = String(model || "");
  return value.startsWith("cloud:") ? `Cloud · ${value.slice(6)}` : value;
}

function previewExcerpt(message) {
  const raw = Array.isArray(message?.content)
    ? message.content.map((item) => (item?.type === "text" ? String(item.text || "") : "")).filter(Boolean).join(" ")
    : String(message?.content || "");
  const clean = raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!clean) return tr("No text.");
  return clean.length > 200 ? `${clean.slice(0, 199)}…` : clean;
}

export default function ConversationPanel({
  conversations = [],
  activeConversationId = null,
  busy = false,
  onClose,
  onNew,
  onOpen,
  onReply,
  onImport,
  onRename,
  onExport,
  onExportAll,
  onCopy,
  onPin,
  onArchive,
  onTag,
  onDelete,
  onClearAll,
  onCleanupChanged,
  showConfirm = async () => false,
  showAlert = async () => {},
}) {
  const [query, setQuery] = useState("");
  const [exportInstruction, setExportInstruction] = useState(() => readExportImportInstruction());
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupDays, setCleanupDays] = useState(() => {
    try { return Math.max(1, Math.min(3650, Number(localStorage.getItem("chat.cleanupDays")) || 90)); } catch (_) { return 90; }
  });
  const [undoToken, setUndoToken] = useState("");
  const [lastDeleted, setLastDeleted] = useState(0);
  const [renamingId, setRenamingId] = useState(null);
  const [draft, setDraft] = useState("");
  const [remoteResults, setRemoteResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [menuId, setMenuId] = useState(null);
  const [tagFilter, setTagFilter] = useState("");
  const [taggingId, setTaggingId] = useState(null);
  const [tagDraft, setTagDraft] = useState("");
  const [importPreview, setImportPreview] = useState(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const dragDepthRef = useRef(0);
  const [sortBy, setSortBy] = useState(() => {
    try { return normalizeConversationSort(localStorage.getItem("chat.sortBy")); } catch (_) { return "date"; }
  });
  const [modelFilter, setModelFilter] = useState("");
  const [searchType, setSearchType] = useState("all");
  const [searchSource, setSearchSource] = useState("all");
  const renameRef = useRef(null);
  const menuRef = useRef(null);
  const menuFocusKeyRef = useRef("ArrowDown");
  const importInputRef = useRef(null);
  const importButtonRef = useRef(null);
  const importPreviewRef = useRef(null);
  const panelRef = useRef(null);
  // Captured during the first render, before React's autoFocus moves focus to
  // the search field, so closing the drawer returns focus to the opener.
  const restoreFocusRef = useRef(typeof document !== "undefined" ? document.activeElement : null);
  // On a phone or a short landscape screen the search field must not pull the
  // keyboard up and scroll the drawer past its title when it opens.
  const focusSearchOnOpen = typeof window !== "undefined"
    && !window.matchMedia("(max-width: 820px), (max-height: 640px)").matches;
  const importPreviewOpen = Boolean(importPreview);
  const importDescriptionId = importPreview
    ? (!importPreview.ok ? "chat-import-error" : importPreview.fileName ? "chat-import-file" : "chat-import-summary")
    : undefined;

  // 1.91.0 — the import preview is a modal above the drawer. Closing it with
  // Cancel or Escape always gives focus back to the Import button, whether the
  // file came from the file picker or from a drag and drop.
  const closeImportPreview = () => {
    setImportPreview(null);
    setTimeout(() => {
      const target = importButtonRef.current;
      if (target && typeof target.focus === "function" && document.contains(target)) {
        try { target.focus(); } catch (_) {}
      }
    }, 0);
  };

  // 1.90.0 — focus starts inside the drawer (on the search field on a wide
  // screen, on the dialog itself on a phone so the keyboard stays closed),
  // Tab stays inside it, and closing gives focus back to the opener.
  useEffect(() => {
    const timer = setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (!focusSearchOnOpen) {
        panel.focus();
        return;
      }
      const search = panel.querySelector(".chat-conversations-search input");
      (search || panel).focus();
    }, 0);
    return () => {
      clearTimeout(timer);
      const target = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (target && typeof target.focus === "function" && document.contains(target)) {
        setTimeout(() => { try { target.focus(); } catch (_) {} }, 0);
      }
    };
    // The drawer mounts once per open; focusSearchOnOpen does not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (renamingId) {
      setTimeout(() => renameRef.current?.focus(), 0);
    }
  }, [renamingId]);

  // 1.91.0 — focus starts on the import preview dialog itself, then Tab and
  // Shift+Tab stay inside it until it closes.
  useEffect(() => {
    if (!importPreviewOpen) return undefined;
    const timer = setTimeout(() => {
      try { importPreviewRef.current?.focus(); } catch (_) {}
    }, 0);
    return () => clearTimeout(timer);
  }, [importPreviewOpen]);

  // 1.91.0 — opening the row menu moves focus inside it so arrow keys work
  // at once. Click opens on the first item, ArrowUp on the last one.
  useEffect(() => {
    if (!menuId) return undefined;
    const timer = setTimeout(() => {
      const menu = menuRef.current?.querySelector(".chat-row-menu");
      if (!menu) return;
      focusMenuItem(menu, menuOpenIndex(menu, menuFocusKeyRef.current));
      menuFocusKeyRef.current = "ArrowDown";
    }, 0);
    return () => clearTimeout(timer);
  }, [menuId]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Tab") {
        trapFocus(event, importPreview ? importPreviewRef.current : panelRef.current);
        return;
      }
      if (event.key !== "Escape") return;
      // The confirmation dialog sits above this panel and owns Escape.
      if (document.querySelector(".app-dialog")) return;
      if (importPreview) {
        closeImportPreview();
      } else if (menuId) {
        const trigger = panelRef.current?.querySelector('.chat-conversation-actions button[aria-expanded="true"]');
        setMenuId(null);
        if (trigger) setTimeout(() => { try { trigger.focus(); } catch (_) {} }, 0);
      } else if (taggingId) {
        setTaggingId(null);
        setTagDraft("");
      } else if (renamingId) {
        setRenamingId(null);
        setDraft("");
      } else {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [renamingId, menuId, taggingId, importPreview, onClose]);

  useEffect(() => {
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  // The server reads every saved file of the profile, not only the open tab.
  // If it cannot answer, the in-memory list still gives an instant result.
  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setRemoteResults(null);
      setSearching(false);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchLlmConversations(clean);
        if (!cancelled) setRemoteResults(results);
      } catch (_) {
        if (!cancelled) {
          setRemoteResults(searchConversationsLocally(conversations, clean).map((item) => ({
            id: item.conversation.id,
            title: item.conversation.title,
            timestamp: item.conversation.timestamp || 0,
            pinned: item.conversation.pinned === true,
            archived: item.conversation.archived === true,
            titleMatch: item.titleMatch === true,
            messageIndex: item.passage?.messageIndex ?? null,
            role: item.passage?.role || "",
            before: item.passage?.prefix || "",
            match: item.passage?.match || "",
            after: item.passage?.suffix || "",
          })));
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, conversations]);

  const rows = useMemo(() => {
    const clean = query.trim();
    if (!clean) {
      return conversations.map((conversation) => ({
        id: conversation.id,
        title: conversation.title,
        timestamp: conversation.timestamp,
        pinned: conversation.pinned === true,
        archived: conversation.archived === true,
        model: conversation.model || "",
        sizeBytes: conversationSizeBytes(conversation),
        count: Array.isArray(conversation.messages) ? conversation.messages.length : 0,
        tags: sanitizeConversationTags(conversation.tags),
        passage: null,
      }));
    }
    if (!remoteResults) return [];
    const needle = normalizeSearchText(clean);
    return remoteResults.map((result) => {
      const local = conversations.find((conversation) => conversation.id === result.id);
      const hasPassage = Boolean(result.role || result.match || result.before || result.after);
      return {
        id: result.id,
        title: result.title,
        timestamp: result.timestamp,
        pinned: result.pinned === true,
        archived: result.archived === true,
        titleMatch: result.titleMatch === true || normalizeSearchText(result.title || "").includes(needle),
        model: local?.model || result.model || "",
        sizeBytes: conversationSizeBytes(local || result),
        count: local && Array.isArray(local.messages) ? local.messages.length : null,
        tags: sanitizeConversationTags(local?.tags),
        passage: hasPassage ? {
          role: result.role,
          prefix: result.before,
          match: result.match,
          suffix: result.after,
        } : null,
        messageIndex: result.messageIndex,
      };
    });
  }, [conversations, query, remoteResults]);

  const allTags = useMemo(() => collectConversationTags(conversations), [conversations]);
  const availableModels = useMemo(() => conversationModels(conversations), [conversations]);
  useEffect(() => {
    if (modelFilter && !availableModels.includes(modelFilter)) setModelFilter("");
  }, [availableModels, modelFilter]);
  const queryActive = Boolean(query.trim());
  const searchFiltersActive = queryActive && (searchType !== "all" || searchSource !== "all");
  const searchRows = queryActive ? filterSearchResults(rows, { type: searchType, role: searchSource }) : rows;
  const modelRows = filterConversationRows(searchRows, modelFilter);
  const sortedRows = sortConversationRows(modelRows, sortBy);
  const visibleRows = filterConversationsByTag(sortedRows, tagFilter);
  const activeRows = visibleRows.filter((row) => !row.archived);
  const archivedRows = visibleRows.filter((row) => row.archived);

  const startTagging = (row) => {
    setMenuId(null);
    setTaggingId(taggingId === row.id ? null : row.id);
    setTagDraft("");
  };

  const commitTag = (id, tags) => {
    onTag?.(id, sanitizeConversationTags(tags));
  };

  const addTagFromDraft = (row) => {
    const next = addConversationTag(row.tags, tagDraft);
    if (next.length !== row.tags.length) commitTag(row.id, next);
    setTagDraft("");
  };

  const removeTag = (row, tag) => {
    commitTag(row.id, removeConversationTag(row.tags, tag));
  };

  const unusedTags = (row) => allTags
    .map((item) => item.tag)
    .filter((tag) => !row.tags.some((own) => own.toLocaleLowerCase() === tag.toLocaleLowerCase()));

  const startRename = (row) => {
    setMenuId(null);
    setRenamingId(row.id);
    setDraft(row.title || "Chat Session");
  };

  const cancelRename = () => {
    setRenamingId(null);
    setDraft("");
  };

  const commitRename = () => {
    const clean = draft.trim();
    if (clean && clean !== rows.find((item) => item.id === renamingId)?.title) {
      onRename?.(renamingId, clean);
    }
    cancelRename();
  };

  const openResult = (row) => {
    onOpen?.(row.id, row.passage
      ? { messageIndex: row.messageIndex, query: query.trim() }
      : undefined);
  };

  const previewImportFile = async (file) => {
    if (!file) return;
    if (file.size > CONVERSATION_IMPORT_LIMIT_BYTES) {
      setImportPreview({ ok: false, error: "The file is larger than 2 MB. Choose a smaller Markdown file.", fileName: file.name, fileSize: file.size });
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseConversationMarkdown(text, { fallbackTitle: file.name });
      const configuredInstruction = readExportImportInstruction().trim();
      const next = parsed.ok
        ? { ...parsed, conversation: applyImportInstruction(parsed.conversation, configuredInstruction), appliedInstruction: configuredInstruction }
        : parsed;
      setImportPreview({ ...next, fileName: file.name, fileSize: file.size });
    } catch (err) {
      setImportPreview({ ok: false, error: "The file could not be read.", detail: err.message || String(err), fileName: file.name, fileSize: file.size });
    }
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await previewImportFile(file);
  };

  // 1.91.0 — drop a Markdown export anywhere on the drawer to open the same
  // preview as the Import button. The preview stays the only save step.
  const hasDraggedFiles = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");
  const canDropImport = !busy && !importPreview;
  const onDrawerDragEnter = (event) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    if (!canDropImport) return;
    dragDepthRef.current += 1;
    setDraggingFile(true);
  };
  const onDrawerDragOver = (event) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    if (canDropImport && event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  };
  const onDrawerDragLeave = (event) => {
    if (!hasDraggedFiles(event)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDraggingFile(false);
  };
  const onDrawerDrop = (event) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setDraggingFile(false);
    if (!canDropImport) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) previewImportFile(file);
  };

  const confirmImport = () => {
    if (!importPreview || !importPreview.ok) return;
    const conversation = importPreview.conversation;
    setImportPreview(null);
    onClose?.();
    onImport?.(conversation);
  };

  const handleCleanup = async ({ days = cleanupDays, oldOnly = false } = {}) => {
    if (cleanupBusy) return;
    setCleanupBusy(true);
    try {
      const targetDays = Math.max(1, Math.min(3650, Math.round(Number(days) || cleanupDays)));
      const payload = await getConversationCleanupCandidates(targetDays, { oldOnly });
      const count = Number(payload.count) || 0;
      const summary = payload.summary || {};
      const maxAgeDays = payload.maxAgeDays || targetDays;
      if (count === 0) {
        await showAlert({
          title: tr("Nothing to clean up"),
          message: oldOnly
            ? `${tr("No conversation older than")} ${maxAgeDays} ${tr("days.")}`
            : `${tr("No empty conversation and nothing older than")} ${maxAgeDays} ${tr("days.")}`,
        });
        return;
      }
      const detail = oldOnly
        ? `${summary.old || count} ${tr("older than")} ${maxAgeDays} ${tr("days")}. ${tr("You can undo right after.")}`
        : `${summary.empty || 0} ${tr("empty")}, ${summary.old || 0} ${tr("older than")} ${maxAgeDays} ${tr("days")}. ${tr("You can undo right after.")}`;
      const ok = await showConfirm({
        title: tr("Clean up conversations"),
        message: `${count} ${count === 1 ? tr("conversation will be deleted.") : tr("conversations will be deleted.")} ${detail}`,
        confirmLabel: `${tr("Delete")} ${count}`,
        cancelLabel: tr("Cancel"),
        danger: true,
      });
      if (!ok) return;
      const result = await deleteConversationCleanup(
        payload.candidates.map((candidate) => candidate.id),
        { days: targetDays, oldOnly }
      );
      if (result.count > 0) {
        setUndoToken(result.token || "");
        setLastDeleted(result.count);
        onCleanupChanged?.();
      }
    } catch (err) {
      await showAlert({ title: tr("Cleanup failed"), message: err.message || String(err), danger: true });
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleUndoCleanup = async () => {
    if (!undoToken || cleanupBusy) return;
    setCleanupBusy(true);
    try {
      const result = await undoConversationCleanup(undoToken);
      setUndoToken("");
      setLastDeleted(0);
      await showAlert({ title: tr("Conversations restored"), message: `${result.count} ${tr("conversation(s) came back.")}` });
      onCleanupChanged?.();
    } catch (err) {
      await showAlert({ title: tr("Undo failed"), message: err.message || String(err), danger: true });
    } finally {
      setCleanupBusy(false);
    }
  };

  // After a confirmed delete the row is gone: focus moves to the next (or
  // previous) conversation, or to the search field when the list is empty.
  const deleteConversationRow = (event, id) => {
    const row = event.currentTarget.closest(".chat-conversation-row");
    const trigger = row?.querySelector('button[aria-haspopup="menu"]');
    const neighbor = row?.nextElementSibling || row?.previousElementSibling;
    const target = neighbor?.querySelector(".chat-conversation-open")
      || panelRef.current?.querySelector(".chat-conversations-search input")
      || panelRef.current?.querySelector(".chat-conversations-close");
    setMenuId(null);
    Promise.resolve(onDelete?.(id)).then((deleted) => {
      if (deleted !== true) {
        // Cancelled: the menu item is gone, so focus returns to the row's … button.
        setTimeout(() => {
          if (trigger && trigger.isConnected && typeof trigger.focus === "function") {
            try { trigger.focus({ preventScroll: true }); } catch (_) {
              try { trigger.focus(); } catch (__) {}
            }
          }
        }, 30);
        return;
      }
      setTimeout(() => {
        const fallback = panelRef.current?.querySelector(".chat-conversations-search input")
          || panelRef.current?.querySelector(".chat-conversations-close");
        const next = target && target.isConnected ? target : fallback;
        if (next && typeof next.focus === "function") {
          try { next.focus({ preventScroll: true }); } catch (_) {
            try { next.focus(); } catch (__) {}
          }
        }
      }, 30);
    }, () => {});
  };

  const renderRow = (row) => {
    const isActive = row.id === activeConversationId;
    const model = modelLabel(row.model);
    return (
      <article
        key={row.id}
        className={`chat-conversation-row ${isActive ? "active" : ""} ${row.archived ? "archived" : ""}`}
      >
        {renamingId === row.id ? (
          <div className="chat-conversation-rename">
            <input
              ref={renameRef}
              value={draft}
              maxLength={160}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitRename();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  cancelRename();
                }
              }}
              aria-label={tr("Conversation name")}
            />
            <button type="button" onClick={commitRename} aria-label={tr("Save name")}><Check size={15} /></button>
            <button type="button" onClick={cancelRename} aria-label={tr("Cancel rename")}><X size={15} /></button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="chat-conversation-open"
              onClick={() => openResult(row)}
              disabled={busy}
            >
              <span className="chat-conversation-title">{row.title}</span>
              <span className="chat-conversation-meta">
                {row.pinned && (
                  <span className="chat-conversation-pinned"><Pin size={11} /> {tr("Pinned")} · </span>
                )}
                {row.archived && <span className="chat-conversation-archived-tag">{tr("Archived")} · </span>}
                {formatWhen(row.timestamp)}
                {row.count != null ? ` · ${row.count} ${row.count === 1 ? tr("message") : tr("messages")}` : ""}
                {model ? ` · ${model}` : ""}
                {sortBy === "size" && row.sizeBytes ? ` · ${formatConversationSize(row.sizeBytes)}` : ""}
              </span>
              {row.tags.length > 0 && (
                <span className="chat-conversation-tags-list">
                  {row.tags.map((tag) => (
                    <span className="chat-conversation-tag" key={tag}><Tag size={9} /> {tag}</span>
                  ))}
                </span>
              )}
              {row.passage && (
                <span className="chat-conversation-snippet">
                  <span className="chat-conversation-snippet-role">{row.passage.role}</span>
                  {row.passage.prefix}
                  <mark>{row.passage.match}</mark>
                  {row.passage.suffix}
                </span>
              )}
            </button>
            <div className="chat-conversation-actions" ref={menuId === row.id ? menuRef : null}>
              {row.passage && row.messageIndex != null && (
                <button
                  type="button"
                  className="chat-conversation-reply"
                  onClick={() => onReply?.(row.id, row.messageIndex)}
                  disabled={busy}
                  title={tr("Reply in this conversation with this message as context")}
                >
                  <Reply size={12} /> {tr("Reply")}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  menuFocusKeyRef.current = "ArrowDown";
                  setMenuId(menuId === row.id ? null : row.id);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                  event.preventDefault();
                  menuFocusKeyRef.current = event.key;
                  setMenuId(row.id);
                }}
                disabled={busy}
                aria-label={`${tr("Actions for")} ${row.title}`}
                title={tr("Actions")}
                aria-expanded={menuId === row.id}
                aria-haspopup="menu"
                className={menuId === row.id ? "active" : ""}
              >
                <MoreHorizontal size={15} />
              </button>
              {menuId === row.id && (
                <div
                  className="chat-row-menu"
                  role="menu"
                  aria-label={`${tr("Actions for")} ${row.title}`}
                  onKeyDown={(event) => {
                    const menu = event.currentTarget;
                    handleMenuNavigation(event, menu, {
                      onClose: () => {
                        setMenuId(null);
                        menuFocusKeyRef.current = "ArrowDown";
                      },
                      trigger: menu.parentElement?.querySelector('button[aria-haspopup="menu"]'),
                    });
                  }}
                >
                  <button type="button" role="menuitem" onClick={() => startRename(row)}>
                    <Pencil size={13} /> {tr("Rename")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuId(null); onExport?.(row.id, "md"); }}
                  >
                    <FileText size={13} /> {tr("Export Markdown")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuId(null); onExport?.(row.id, "txt"); }}
                  >
                    <FileText size={13} /> {tr("Export plain text")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuId(null); onCopy?.(row.id); }}
                  >
                    <Copy size={13} /> {tr("Copy conversation")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuId(null); onPin?.(row.id, !row.pinned); }}
                  >
                    {row.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                    {row.pinned ? tr("Unpin") : tr("Pin to top")}
                  </button>
                  <button type="button" role="menuitem" onClick={() => startTagging(row)}>
                    <Tag size={13} /> {tr("Tags")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuId(null); onArchive?.(row.id, !row.archived); }}
                  >
                    {row.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                    {row.archived ? tr("Unarchive") : tr("Archive")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="danger"
                    onClick={(event) => deleteConversationRow(event, row.id)}
                  >
                    <Trash2 size={13} /> {tr("Delete")}
                  </button>
                </div>
              )}
            </div>
            {taggingId === row.id && (
              <div className="chat-conversation-tag-editor">
                <div className="chat-tag-editor-head">
                  <span><Tag size={12} /> {tr("Tags for this conversation")}</span>
                  <button
                    type="button"
                    onClick={() => { setTaggingId(null); setTagDraft(""); }}
                    aria-label={tr("Close tag editor")}
                    title={tr("Done")}
                  >
                    <X size={13} />
                  </button>
                </div>
                {row.tags.length > 0 && (
                  <div className="chat-tag-editor-current">
                    {row.tags.map((tag) => (
                      <span className="chat-conversation-tag editable" key={tag}>
                        {tag}
                        <button
                          type="button"
                          onClick={() => removeTag(row, tag)}
                          aria-label={`${tr("Remove tag")} ${tag}`}
                          title={tr("Remove tag")}
                        >
                          <X size={9} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="chat-tag-editor-input">
                  <input
                    value={tagDraft}
                    maxLength={MAX_TAG_CHARS}
                    onChange={(event) => setTagDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addTagFromDraft(row);
                      }
                    }}
                    placeholder={tr("Add a tag, for example Work")}
                    aria-label={tr("New tag")}
                    disabled={row.tags.length >= MAX_CONVERSATION_TAGS}
                  />
                  <button
                    type="button"
                    onClick={() => addTagFromDraft(row)}
                    disabled={!tagDraft.trim() || row.tags.length >= MAX_CONVERSATION_TAGS}
                  >
                    {tr("Add")}
                  </button>
                </div>
                {row.tags.length >= MAX_CONVERSATION_TAGS && (
                  <span className="chat-tag-editor-hint">{MAX_CONVERSATION_TAGS} {tr("tags maximum for one conversation")}</span>
                )}
                {unusedTags(row).length > 0 && (
                  <div className="chat-tag-editor-suggestions">
                    <span>{tr("Use an existing tag")}</span>
                    <div>
                      {unusedTags(row).map((tag) => (
                        <button
                          type="button"
                          key={tag}
                          onClick={() => commitTag(row.id, addConversationTag(row.tags, tag))}
                          disabled={row.tags.length >= MAX_CONVERSATION_TAGS}
                        >
                          <Plus size={9} /> {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </article>
    );
  };

  const noResults = rows.length === 0 && !searching && query.trim();

  return (
    <div
      className="chat-conversations-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
      onDragEnter={onDrawerDragEnter}
      onDragOver={onDrawerDragOver}
      onDragLeave={onDrawerDragLeave}
      onDrop={onDrawerDrop}
    >
      <section ref={panelRef} tabIndex={-1} className="chat-conversations-panel" role="dialog" aria-modal="true" aria-label={tr("Conversations")}>
        <header className="chat-conversations-header">
          <div className="chat-conversations-heading">
            <span className="chat-conversations-icon"><MessageSquare size={18} /></span>
            <div>
              <h3>{tr("Conversations")}</h3>
              <p>{conversations.length} {tr("saved · the newest 100 are kept")}</p>
            </div>
          </div>
          <button type="button" className="chat-conversations-close" onClick={onClose} aria-label={tr("Close conversations")}>
            <X size={18} />
          </button>
        </header>

        <div className="chat-conversations-tools">
          <button type="button" className="m3-btn m3-btn-filled" onClick={onNew} disabled={busy}>
            <Plus size={15} /> {tr("New conversation")}
          </button>
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            onClick={onExportAll}
            disabled={busy || conversations.length === 0}
            title={tr("Export every conversation in one Markdown file")}
          >
            <Download size={14} /> {tr("Export all (.md)")}
          </button>
          <button
            ref={importButtonRef}
            type="button"
            className="m3-btn m3-btn-outlined"
            onClick={() => importInputRef.current?.click()}
            disabled={busy}
            title={tr("Import a conversation from a Markdown file")}
          >
            <Upload size={14} /> {tr("Import (.md)")}
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".md,.markdown,text/markdown,text/plain"
            onChange={handleImportFile}
            hidden
          />
          <button
            type="button"
            className="m3-btn m3-btn-outlined chat-conversations-clear"
            onClick={onClearAll}
            disabled={busy || conversations.length === 0}
          >
            <Trash2 size={14} /> {tr("Clear all")}
          </button>
          <label
            className="chat-cleanup-age"
            title={tr("Empty conversations and conversations older than this number of days are offered for cleanup.")}
          >
            {tr("Older than")}
            <input
              className="chat-cleanup-age-input"
              type="number"
              min="1"
              max="3650"
              step="1"
              value={cleanupDays}
              onChange={(event) => {
                const next = Math.max(1, Math.min(3650, Math.round(Number(event.target.value) || 90)));
                setCleanupDays(next);
                try { localStorage.setItem("chat.cleanupDays", String(next)); } catch (_) {}
              }}
              aria-label={tr("Cleanup age in days")}
            />
            {tr("days")}
          </label>
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            onClick={() => handleCleanup({ days: 30, oldOnly: true })}
            disabled={cleanupBusy || busy || conversations.length === 0}
            title={tr("Delete conversations older than 30 days, with confirmation")}
          >
            {cleanupBusy ? <LoaderCircle size={14} className="progress-spinner" /> : <Trash2 size={14} />} {tr("Delete > 30 days")}
          </button>
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            onClick={() => handleCleanup()}
            disabled={cleanupBusy || busy || conversations.length === 0}
            title={tr("Delete empty chats and chats older than the chosen number of days, with undo")}
          >
            {cleanupBusy ? <LoaderCircle size={14} className="progress-spinner" /> : <Trash2 size={14} />} {tr("Clean up")}
          </button>

          {undoToken && (
            <div className="chat-cleanup-undo" role="status">
              <span>{lastDeleted} {lastDeleted === 1 ? tr("conversation deleted") : tr("conversations deleted")}</span>
              <button type="button" onClick={handleUndoCleanup} disabled={cleanupBusy}>
                <Undo2 size={13} /> {tr("Undo")}
              </button>
            </div>
          )}
        </div>

        <div className="chat-export-instruction">
          <label className="chat-export-instruction-head" htmlFor="chat-export-import-instruction">
            <span>{tr("Permanent instruction for export and import")}</span>
            {exportInstruction.trim() && <span className="chat-export-instruction-badge">{tr("Instruction active")}</span>}
          </label>
          <textarea
            id="chat-export-import-instruction"
            className="chat-export-instruction-input"
            value={exportInstruction}
            onChange={(event) => {
              const next = sanitizeExportImportInstruction(event.target.value);
              setExportInstruction(next);
              writeExportImportInstruction(next);
            }}
            placeholder={tr("Empty by default. Example: Answer in French and keep code unchanged.")}
            rows={2}
            maxLength={EXPORT_IMPORT_INSTRUCTION_MAX}
          />
          <p className="chat-export-instruction-help">
            {tr("Applied to every export and to imported conversations. Saved in this browser.")}
          </p>
        </div>

        <label className="chat-conversations-search">
          <Search size={14} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // 1.90.0 — Escape clears the search text first; a second Escape
              // closes the drawer through the panel handler.
              if (event.key !== "Escape" || !query) return;
              event.preventDefault();
              event.stopPropagation();
              setQuery("");
            }}
            placeholder={tr("Search every message, without accents")}
            aria-label={tr("Search every message of this profile")}
            autoFocus={focusSearchOnOpen}
          />
          {query && (
            <button
              type="button"
              className="chat-conversations-search-clear"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setQuery("");
              }}
              aria-label={tr("Clear")}
              title={tr("Clear")}
            >
              <X size={14} />
            </button>
          )}
          {searching && <LoaderCircle size={13} className="progress-spinner" />}
        </label>

        {queryActive && (
          <div className="chat-conversations-search-filters" role="group" aria-label={tr("Filter search results")}>
            <label className="chat-conversations-search-filter">
              <span>{tr("Type")}</span>
              <select
                value={searchType}
                onChange={(event) => setSearchType(normalizeSearchResultType(event.target.value))}
                aria-label={tr("Filter results by type")}
              >
                <option value="all">{tr("All types")}</option>
                <option value="title">{tr("Titles")}</option>
                <option value="message">{tr("Messages")}</option>
              </select>
            </label>
            <label className="chat-conversations-search-filter">
              <span>{tr("Source")}</span>
              <select
                value={searchSource}
                onChange={(event) => setSearchSource(normalizeSearchResultRole(event.target.value))}
                aria-label={tr("Filter results by source")}
              >
                <option value="all">{tr("All sources")}</option>
                <option value="user">{tr("Your messages")}</option>
                <option value="assistant">{tr("Assistant replies")}</option>
              </select>
            </label>
            {searchFiltersActive && (
              <button
                type="button"
                className="chat-conversations-search-reset"
                onClick={() => { setSearchType("all"); setSearchSource("all"); }}
              >
                {tr("Reset filters")}
              </button>
            )}
          </div>
        )}

        <div className="chat-conversations-controls">
          <label className="chat-conversations-sort">
            <ArrowUpDown size={13} />
            <span>{tr("Sort")}</span>
            <select
              value={sortBy}
              onChange={(event) => {
                const next = normalizeConversationSort(event.target.value);
                setSortBy(next);
                try { localStorage.setItem("chat.sortBy", next); } catch (_) {}
              }}
              aria-label={tr("Sort conversations")}
            >
              <option value="date">{tr("Date (newest)")}</option>
              <option value="title">{tr("Title (A-Z)")}</option>
              <option value="size">{tr("Size (largest)")}</option>
            </select>
          </label>
          <label className="chat-conversations-model-filter">
            <span>{tr("Model")}</span>
            <select
              value={modelFilter}
              onChange={(event) => setModelFilter(event.target.value)}
              aria-label={tr("Filter conversations by model")}
            >
              <option value="">{tr("All models")}</option>
              {availableModels.map((model) => (
                <option key={model} value={model}>{modelLabel(model)}</option>
              ))}
            </select>
          </label>
        </div>

        {allTags.length > 0 && (
          <div className="chat-conversations-tags-filter" role="group" aria-label={tr("Filter conversations by tag")}>
            <span className="chat-tags-filter-label"><Tag size={12} /> {tr("Filter")}</span>
            <button
              type="button"
              className={!tagFilter ? "active" : ""}
              onClick={() => setTagFilter("")}
            >
              {tr("All")}
            </button>
            {allTags.map(({ tag, count }) => (
              <button
                type="button"
                key={tag}
                className={tagFilter.toLocaleLowerCase() === tag.toLocaleLowerCase() ? "active" : ""}
                onClick={() => setTagFilter(tag)}
                title={`${tag} · ${count}`}
              >
                {tag} <span>{count}</span>
              </button>
            ))}
          </div>
        )}

        <div className="chat-conversations-list">
          {conversations.length === 0 && !query.trim() ? (
            <div className="chat-conversations-empty chat-conversations-empty-state">
              <MessageSquare size={26} />
              <b>{tr("No conversations yet")}</b>
              <span>{tr("Start a new conversation to see it here.")}</span>
              <button type="button" className="m3-btn m3-btn-filled" onClick={onNew} disabled={busy}>
                <Plus size={14} /> {tr("New conversation")}
              </button>
            </div>
          ) : searchFiltersActive && visibleRows.length === 0 ? (
            <div className="chat-conversations-empty">
              <Search size={24} />
              <b>{tr("No result with these filters")}</b>
              <span>{tr("Choose another type or source, or reset the filters.")}</span>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() => { setSearchType("all"); setSearchSource("all"); }}
              >
                {tr("Reset filters")}
              </button>
            </div>
          ) : (modelFilter || tagFilter) && visibleRows.length === 0 ? (
            <div className="chat-conversations-empty">
              {modelFilter ? <MessageSquare size={24} /> : <Tag size={24} />}
              <b>{modelFilter ? tr("No conversation with this model") : tr("No conversation with this tag")}</b>
              <span>{modelFilter ? tr("Pick another model or All models.") : tr("Pick another tag or All.")}</span>
              {modelFilter && (
                <button type="button" className="m3-btn m3-btn-outlined" onClick={() => setModelFilter("")}>
                  {tr("All models")}
                </button>
              )}
            </div>
          ) : query.trim() && noResults ? (
            <div className="chat-conversations-empty">
              <MessageSquare size={24} />
              <b>{tr("No match")}</b>
              <span>{tr("Try another word.")}</span>
            </div>
          ) : (
            <>
              {activeRows.map(renderRow)}
              {archivedRows.length > 0 && (
                <details className="chat-archived-section">
                  <summary>
                    <Archive size={14} />
                    <span>{tr("Archived")}</span>
                    <span className="chat-archived-count">{archivedRows.length}</span>
                    <ChevronDown size={14} className="chat-archived-chevron" />
                  </summary>
                  <div className="chat-archived-list">{archivedRows.map(renderRow)}</div>
                </details>
              )}
            </>
          )}
        </div>

        <footer className="chat-conversations-footer">
          {tr("Saved in this browser. A copy also goes to the app folder on the stick.")}
          <span className="chat-conversations-drop-hint">{tr("You can also drop a .md file in this panel to preview an import.")}</span>
        </footer>
      </section>

      {importPreview && (
        <div
          className="chat-import-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeImportPreview();
          }}
        >
          <section ref={importPreviewRef} tabIndex={-1} className="chat-import-preview" role="dialog" aria-modal="true" aria-labelledby="chat-import-title" aria-describedby={importDescriptionId}>
            <header className="chat-import-header">
              <div>
                <Upload size={16} />
                <h3 id="chat-import-title">{importPreview.ok ? tr("Preview before import") : tr("Import impossible")}</h3>
              </div>
              <button type="button" onClick={closeImportPreview} aria-label={tr("Cancel")} title={tr("Cancel")}>
                <X size={16} />
              </button>
            </header>
            {importPreview.fileName && (
              <div id="chat-import-file" className="chat-import-file">
                <FileText size={12} />
                <span>{importPreview.fileName}</span>
                {Number.isFinite(importPreview.fileSize) && <em>{formatConversationSize(importPreview.fileSize)}</em>}
              </div>
            )}
            {importPreview.ok ? (
              <>
                <div id="chat-import-summary" className="chat-import-summary">
                  <b>{importPreview.conversation.title}</b>
                  <span>
                    {importPreview.conversation.messages.length} {importPreview.conversation.messages.length === 1 ? tr("message") : tr("messages")}
                    {importPreview.conversation.model ? ` · ${modelLabel(importPreview.conversation.model)}` : ""}
                  </span>
                </div>
                {importPreview.conversation.chatSettings?.systemPrompt && (
                  <div className="chat-import-system">
                    <b>
                      {tr("Permanent instruction")}
                      {importPreview.appliedInstruction && <span className="chat-import-system-source">{tr("Export/import instruction")}</span>}
                    </b>
                    <p>{importPreview.conversation.chatSettings.systemPrompt}</p>
                  </div>
                )}
                {importPreview.warnings.length > 0 && (
                  <div className="chat-import-warning">{importPreview.warnings.map((warning) => tr(warning)).join(" ")}</div>
                )}
                <div className="chat-import-messages">
                  {importPreview.conversation.messages.map((message, index) => (
                    <div className="chat-import-message" key={`import-${index}`}>
                      <span className={`chat-import-role ${message.role}`}>
                        {message.role === "user" ? tr("User") : message.role === "assistant" ? tr("Assistant") : tr("System")}
                      </span>
                      <p>{previewExcerpt(message)}</p>
                      {message.error && <span className="chat-import-message-error">{message.error}</span>}
                    </div>
                  ))}
                </div>
                <footer className="chat-import-actions">
                  <button type="button" className="m3-btn m3-btn-outlined" onClick={closeImportPreview}>{tr("Cancel")}</button>
                  <button type="button" className="m3-btn m3-btn-filled" onClick={confirmImport}>
                    <Check size={14} /> {tr("Import the conversation")}
                  </button>
                </footer>
              </>
            ) : (
              <>
                <div id="chat-import-error" className="chat-import-error" role="alert">
                  {tr(importPreview.error)}{importPreview.detail ? ` (${importPreview.detail})` : ""}
                </div>
                <footer className="chat-import-actions">
                  <button type="button" className="m3-btn m3-btn-outlined" onClick={closeImportPreview}>{tr("Close")}</button>
                </footer>
              </>
            )}
          </section>
        </div>
      )}
      {draggingFile && !importPreview && (
        <div className="chat-import-drop" aria-hidden="true">
          <Upload size={30} />
          <b>{tr("Drop the Markdown file here")}</b>
          <span>{tr("The import preview opens before anything is saved.")}</span>
        </div>
      )}
    </div>
  );
}
