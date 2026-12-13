/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 *
 * A conversation drawer that works on a desktop and on a phone. It is rendered
 * inside Text Chat so the phone does not need the off-canvas sidebar.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, LoaderCircle, MessageSquare, Pencil, Pin, PinOff, Plus, Search, Trash2, Undo2, X } from "lucide-react";
import { searchConversations } from "../utils/conversationSearch.mjs";
import { deleteConversationCleanup, getConversationCleanupCandidates, undoConversationCleanup } from "../services/api";
import { tr } from "../i18n";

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

export default function ConversationPanel({
  conversations = [],
  activeConversationId = null,
  busy = false,
  onClose,
  onNew,
  onOpen,
  onRename,
  onPin,
  onDelete,
  onClearAll,
  onCleanupChanged,
  showConfirm = async () => false,
  showAlert = async () => {},
}) {
  const [query, setQuery] = useState("");
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [undoToken, setUndoToken] = useState("");
  const [lastDeleted, setLastDeleted] = useState(0);
  const [renamingId, setRenamingId] = useState(null);
  const [draft, setDraft] = useState("");
  const renameRef = useRef(null);

  useEffect(() => {
    if (renamingId) {
      setTimeout(() => renameRef.current?.focus(), 0);
    }
  }, [renamingId]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      // The confirmation dialog sits above this panel and owns Escape.
      if (document.querySelector(".app-dialog")) return;
      if (renamingId) {
        setRenamingId(null);
        setDraft("");
      } else {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [renamingId, onClose]);

  const results = useMemo(() => searchConversations(conversations, query), [conversations, query]);

  const startRename = (conversation) => {
    setRenamingId(conversation.id);
    setDraft(conversation.title || "Chat Session");
  };

  const cancelRename = () => {
    setRenamingId(null);
    setDraft("");
  };

  const commitRename = () => {
    const clean = draft.trim();
    if (clean && clean !== conversations.find((item) => item.id === renamingId)?.title) {
      onRename?.(renamingId, clean);
    }
    cancelRename();
  };

  const handleCleanup = async () => {
    if (cleanupBusy) return;
    setCleanupBusy(true);
    try {
      const payload = await getConversationCleanupCandidates();
      const count = Number(payload.count) || 0;
      if (count === 0) {
        await showAlert({
          title: tr("Nothing to clean up"),
          message: tr("No empty conversation and nothing older than 90 days."),
        });
        return;
      }
      const ok = await showConfirm({
        title: tr("Clean up conversations"),
        message: count === 1
          ? `1 ${tr("conversation will be deleted: empty chats and chats older than 90 days. You can undo right after.")}`
          : `${count} ${tr("conversations will be deleted: empty chats and chats older than 90 days. You can undo right after.")}`,
        confirmLabel: `${tr("Delete")} ${count}`,
        cancelLabel: tr("Cancel"),
        danger: true,
      });
      if (!ok) return;
      const result = await deleteConversationCleanup(payload.candidates.map((candidate) => candidate.id));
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

  return (
    <div
      className="chat-conversations-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <section className="chat-conversations-panel" role="dialog" aria-modal="true" aria-label={tr("Conversations")}>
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
            className="m3-btn m3-btn-outlined chat-conversations-clear"
            onClick={onClearAll}
            disabled={busy || conversations.length === 0}
          >
            <Trash2 size={14} /> {tr("Clear all")}
          </button>
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            onClick={handleCleanup}
            disabled={cleanupBusy || busy || conversations.length === 0}
            title={tr("Delete empty chats and chats older than 90 days, with undo")}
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

        <label className="chat-conversations-search">
          <Search size={14} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr("Search title or message text")}
            aria-label={tr("Search conversations by title or message text")}
            autoFocus
          />
        </label>

        <div className="chat-conversations-list">
          {results.length === 0 ? (
            <div className="chat-conversations-empty">
              <MessageSquare size={24} />
              <b>{conversations.length === 0 ? tr("No saved conversations") : tr("No match")}</b>
              <span>{conversations.length === 0 ? tr("Send a message and it appears here.") : tr("Try another word.")}</span>
            </div>
          ) : (
            results.map(({ conversation, titleMatch, passage }) => {
              const isActive = conversation.id === activeConversationId;
              const count = Array.isArray(conversation.messages) ? conversation.messages.length : 0;
              const model = modelLabel(conversation.model);
              return (
                <article key={conversation.id} className={`chat-conversation-row ${isActive ? "active" : ""}`}>
                  {renamingId === conversation.id ? (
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
                        onClick={() => onOpen?.(conversation.id)}
                        disabled={busy}
                      >
                        <span className="chat-conversation-title">{conversation.title}</span>
                        <span className="chat-conversation-meta">
                          {conversation.pinned && (
                            <span className="chat-conversation-pinned"><Pin size={11} /> {tr("Pinned")} · </span>
                          )}
                          {formatWhen(conversation.timestamp)} · {count} {count === 1 ? tr("message") : tr("messages")}{model ? ` · ${model}` : ""}
                        </span>
                        {passage && (
                          <span className="chat-conversation-snippet">
                            <span className="chat-conversation-snippet-role">{passage.role}</span>
                            {passage.clippedStart ? "…" : ""}{passage.prefix}
                            <mark>{passage.match}</mark>
                            {passage.suffix}{passage.clippedEnd ? "…" : ""}
                          </span>
                        )}
                        {!passage && titleMatch && (
                          <span className="chat-conversation-snippet chat-conversation-snippet-title">{tr("Title match")} · {count} {count === 1 ? tr("message") : tr("messages")}</span>
                        )}
                      </button>
                      <div className="chat-conversation-actions">
                        <button
                          type="button"
                          onClick={() => onPin?.(conversation.id, !conversation.pinned)}
                          disabled={busy}
                          aria-label={conversation.pinned ? `${tr("Unpin")} ${conversation.title}` : `${tr("Pin to top")} ${conversation.title}`}
                          title={conversation.pinned ? tr("Unpin") : tr("Pin to top")}
                          className={conversation.pinned ? "active" : ""}
                        >
                          {conversation.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => startRename(conversation)}
                          disabled={busy}
                          aria-label={`${tr("Rename")} ${conversation.title}`}
                          title={tr("Rename")}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete?.(conversation.id)}
                          disabled={busy}
                          aria-label={`${tr("Delete")} ${conversation.title}`}
                          title={tr("Delete")}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })
          )}
        </div>

        <footer className="chat-conversations-footer">
          {tr("Saved in this browser. A copy also goes to the app folder on the stick.")}
        </footer>
      </section>
    </div>
  );
}
