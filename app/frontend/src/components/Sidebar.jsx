/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useEffect, useState } from "react";
import { t, tr, useLanguage } from "../i18n";
import { Image, Images, FolderDown, MessageSquare, Mic, Settings, Shield, Terminal, ChevronDown, ChevronUp, Trash2, Volume2, Clapperboard, Music, PackageCheck, Puzzle, Bot, Code2, Server, Target, Gauge, BrainCircuit, HelpCircle, Keyboard, X } from "lucide-react";

function formatSidebarDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const dateStr = date.toLocaleDateString();
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${dateStr} ${timeStr}`;
}

function Sidebar({ 
  collapsed = false,
  activeTab, 
  setActiveTab, 
  onNavigate = null,
  onCloseMobile = null,
  drawerRef = null,
  specs,
  conversations = [],
  activeConversationId,
  setActiveConversationId,
  showHistory,
  setShowHistory,
  onDeleteConversation,
  speechTranscriptions = [],
  selectedSpeechTranscript,
  setSelectedSpeechTranscript,
  showSpeechHistory,
  setShowSpeechHistory,
  onDeleteSpeechTranscription,
  ttsOutputs = [],
  selectedTtsOutput,
  setSelectedTtsOutput,
  showTtsHistory,
  setShowTtsHistory,
  onDeleteTtsOutput,
  plugins = null,
  language = "en",
  onOpenHelp = null,
  onOpenShortcuts = null,
}) {
  useLanguage();
  const videoEnabled = plugins?.videoGeneration?.enabled !== false;

  // A nav row is a div with role="button"; Enter and Space must act like a
  // click. A key on the nested history arrow must not activate the row.
  const navigate = (tab) => {
    if (onNavigate) onNavigate(tab);
    else setActiveTab(tab);
  };
  const activateNavKey = (event, tab) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      navigate(tab);
    }
  };
  const activateHistoryKey = (event, action) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      action();
    }
  };

  // After a confirmed delete the row is gone: focus moves to the next (or
  // previous) row in the same list, or to the section arrow when the list is
  // now empty. Cancelling keeps the normal dialog focus return.
  const deleteHistoryItem = (event, action) => {
    const button = event.currentTarget;
    const row = button.closest(".sidebar-history-item");
    const wrapper = button.closest(".nav-item-wrapper");
    const neighbor = row?.nextElementSibling || row?.previousElementSibling;
    const target = neighbor?.querySelector(".sidebar-history-open") || wrapper?.querySelector(".history-toggle-arrow");
    Promise.resolve(action()).then((deleted) => {
      if (deleted !== true) return;
      setTimeout(() => {
        const fallback = wrapper?.querySelector(".history-toggle-arrow");
        const next = target && target.isConnected ? target : fallback;
        if (next && typeof next.focus === "function") {
          try { next.focus({ preventScroll: true }); } catch (_) {
            try { next.focus(); } catch (__) {}
          }
        }
      }, 30);
    }, () => {});
  };

  // The build version is shown in the footer; it also makes support requests
  // and bug reports unambiguous. A Tauri build without the local server simply
  // leaves the label empty.
  const [studioVersion, setStudioVersion] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch("/api/version")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.version) setStudioVersion(data.version);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <div
      ref={drawerRef}
      className={`sidebar ${collapsed ? "collapsed" : ""}`}
      inert={collapsed ? true : undefined}
      aria-hidden={collapsed ? "true" : undefined}
    >
      <div>
        {/* Sidebar Header */}
        <div className="sidebar-logo">
          <Shield className="sidebar-logo-icon" />
          <span className="sidebar-logo-text">{tr("Local AI Studio")}</span>
          {onCloseMobile && (
            <button
              type="button"
              className="sidebar-mobile-close"
              onClick={onCloseMobile}
              aria-label={tr("Close navigation")}
              title={tr("Close navigation")}
            >
              <X size={20} />
            </button>
          )}
        </div>

        {/* Sidebar Navigation Links (Material 3 style) */}
        <nav className="nav-list" aria-label={tr("Main navigation")}>
          {plugins?.imageGeneration?.enabled !== false && (
          <div
            className={`nav-item ${activeTab === "generator" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "generator" ? "page" : undefined}
            onClick={() => navigate("generator")}
            onKeyDown={(event) => activateNavKey(event, "generator")}
          >
            <Image size={20} />
            <span>{t("nav.image")}</span>
          </div>
          )}

          {plugins?.textChat?.enabled !== false && (
          <div className="nav-item-wrapper" style={{ display: "flex", flexDirection: "column" }}>
            <div
              className={`nav-item nav-item-with-action ${activeTab === "chat" ? "active" : ""}`}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", boxSizing: "border-box" }}
            >
              <button
                type="button"
                className="nav-item-main"
                aria-current={activeTab === "chat" ? "page" : undefined}
                onClick={() => navigate("chat")}
              >
                <MessageSquare size={20} />
                <span>{t("nav.chat")}</span>
              </button>
              {plugins?.chatHistory?.enabled !== false && (
              <button
                type="button"
                onClick={() => setShowHistory(!showHistory)}
                style={{
                  background: "none",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                  padding: "4px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "50%",
                  transition: "background-color 0.2s"
                }}
                className="history-toggle-arrow"
                aria-label={showHistory ? tr("Hide chat history") : tr("Show chat history")}
                aria-expanded={showHistory}
                aria-controls="sidebar-chat-history"
                title={showHistory ? tr("Hide Chat History") : tr("Show Chat History")}
              >
                {showHistory ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              )}
            </div>

            {/* Sidebar Chat History List */}
            {showHistory && plugins?.chatHistory?.enabled !== false && (
              <div 
                id="sidebar-chat-history"
                className="sidebar-history-list" 
                style={{ 
                  paddingLeft: "14px", 
                  marginTop: "6px", 
                  marginBottom: "6px",
                  display: "flex", 
                  flexDirection: "column", 
                  gap: "4px", 
                  maxHeight: "220px", 
                  overflowY: "auto",
                  borderLeft: "2px solid var(--border-color)"
                }}
              >
                {conversations.length === 0 ? (
                  <div style={{ padding: "8px 12px", fontSize: "0.78rem", color: "var(--md-sys-color-outline)", opacity: 0.8 }}>
                    {tr("No saved chats")}
                  </div>
                ) : (
                  conversations.map((conv) => {
                    const isActive = activeConversationId === conv.id;
                    return (
                      <div
                        key={conv.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          borderRadius: "var(--md-shape-corner-small)",
                          fontSize: "0.78rem",
                          background: isActive ? "var(--md-sys-color-secondary-container)" : "transparent",
                          color: isActive ? "var(--md-sys-color-on-secondary-container)" : "var(--md-sys-color-on-surface-variant)",
                          border: isActive ? "1px solid var(--md-sys-color-outline-variant)" : "1px solid transparent",
                          transition: "background 0.2s"
                        }}
                        className="sidebar-history-item"
                      >
                        <button
                          type="button"
                          className="sidebar-history-open"
                          onClick={() => {
                            setActiveConversationId(conv.id);
                            navigate("chat");
                          }}
                          aria-current={isActive ? "page" : undefined}
                          title={conv.title}
                        >
                          <span style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            flex: 1,
                            minWidth: 0,
                            fontWeight: isActive ? 600 : 400
                          }}>
                            {conv.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => deleteHistoryItem(e, () => onDeleteConversation(conv.id, e))}
                          style={{
                            background: "none",
                            border: "none",
                            color: "var(--md-sys-color-outline)",
                            cursor: "pointer",
                            padding: "2px",
                            marginLeft: "6px",
                            display: "flex",
                            alignItems: "center"
                          }}
                          className="sidebar-history-delete"
                          aria-label={`${tr("Delete Conversation")} ${conv.title}`}
                          title={tr("Delete Conversation")}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
          )}

          {plugins?.coaching?.enabled !== false && (
            <div
              className={`nav-item ${activeTab === "coach" ? "active" : ""}`}
              role="button"
              tabIndex={0}
              aria-current={activeTab === "coach" ? "page" : undefined}
              onClick={() => navigate("coach")}
              onKeyDown={(event) => activateNavKey(event, "coach")}
            >
              <Target size={20} />
              <span>{t("nav.coach")}</span>
            </div>
          )}

          {plugins?.speechRecognition?.enabled !== false && (
          <div className="nav-item-wrapper" style={{ display: "flex", flexDirection: "column" }}>
            <div
              className={`nav-item nav-item-with-action ${activeTab === "speech" ? "active" : ""}`}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", boxSizing: "border-box" }}
            >
              <button
                type="button"
                className="nav-item-main"
                aria-current={activeTab === "speech" ? "page" : undefined}
                onClick={() => navigate("speech")}
              >
                <Mic size={20} />
                <span>{t("nav.speech")}</span>
              </button>
              {plugins?.speechHistory?.enabled !== false && (
              <button
                type="button"
                onClick={() => setShowSpeechHistory(!showSpeechHistory)}
                style={{
                  background: "none",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                  padding: "4px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "50%",
                  transition: "background-color 0.2s"
                }}
                className="history-toggle-arrow"
                aria-label={showSpeechHistory ? tr("Hide transcriptions") : tr("Show transcriptions")}
                aria-expanded={showSpeechHistory}
                aria-controls="sidebar-speech-history"
                title={showSpeechHistory ? tr("Hide Transcriptions") : tr("Show Transcriptions")}
              >
                {showSpeechHistory ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              )}
            </div>

            {showSpeechHistory && plugins?.speechHistory?.enabled !== false && (
              <div
                id="sidebar-speech-history"
                className="sidebar-history-list"
                style={{
                  paddingLeft: "14px",
                  marginTop: "6px",
                  marginBottom: "6px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  maxHeight: "220px",
                  overflowY: "auto",
                  borderLeft: "2px solid var(--border-color)"
                }}
              >
                {speechTranscriptions.length === 0 ? (
                  <div style={{ padding: "8px 12px", fontSize: "0.78rem", color: "var(--md-sys-color-outline)", opacity: 0.8 }}>
                    {tr("No saved transcriptions")}
                  </div>
                ) : (
                  speechTranscriptions.map((item) => {
                    const itemId = item.filename || item.metadata || item.textFile;
                    const isActive = selectedSpeechTranscript && (selectedSpeechTranscript.filename || selectedSpeechTranscript.metadata || selectedSpeechTranscript.textFile) === itemId;
                    const title = item.displayName || item.sourceFilename || item.textFile || item.filename || tr("Transcript");
                    const date = formatSidebarDate(item.modifiedAt || item.createdAt);
                    return (
                      <div
                        key={itemId}
                        style={{
                          display: "flex",
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          borderRadius: "var(--md-shape-corner-small)",
                          fontSize: "0.78rem",
                          background: isActive ? "var(--md-sys-color-secondary-container)" : "transparent",
                          color: isActive ? "var(--md-sys-color-on-secondary-container)" : "var(--md-sys-color-on-surface-variant)",
                          border: isActive ? "1px solid var(--md-sys-color-outline-variant)" : "1px solid transparent",
                          transition: "background 0.2s"
                        }}
                        className="sidebar-history-item"
                      >
                        <button
                          type="button"
                          className="sidebar-history-open"
                          onClick={() => {
                            setSelectedSpeechTranscript(item);
                            navigate("speech");
                          }}
                          aria-current={isActive ? "page" : undefined}
                          title={title}
                        >
                          <div style={{ display: "flex", flexDirection: "column", gap: "2px", flex: 1, minWidth: 0 }}>
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: isActive ? 600 : 400 }}>
                              {title}
                            </span>
                            {date && (
                              <span style={{ fontSize: "0.68rem", color: "var(--md-sys-color-on-surface-variant)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {date}
                              </span>
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => deleteHistoryItem(e, () => onDeleteSpeechTranscription?.(item, e))}
                          style={{
                            background: "none",
                            border: "none",
                            color: "var(--md-sys-color-outline)",
                            cursor: "pointer",
                            padding: "2px",
                            marginLeft: "6px",
                            display: "flex",
                            alignItems: "center"
                          }}
                          className="sidebar-history-delete"
                          aria-label={`${tr("Delete Transcription")} ${title}`}
                          title={tr("Delete Transcription")}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
          )}

          {plugins?.ttsSpeech?.enabled !== false && (
          <div className="nav-item-wrapper" style={{ display: "flex", flexDirection: "column" }}>
            <div
              className={`nav-item nav-item-with-action ${activeTab === "tts" ? "active" : ""}`}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", boxSizing: "border-box" }}
            >
              <button
                type="button"
                className="nav-item-main"
                aria-current={activeTab === "tts" ? "page" : undefined}
                onClick={() => navigate("tts")}
              >
                <Volume2 size={20} />
                <span>{t("nav.tts")}</span>
              </button>
              {plugins?.ttsHistory?.enabled !== false && (
              <button
                type="button"
                onClick={() => setShowTtsHistory(!showTtsHistory)}
                style={{
                  background: "none",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                  padding: "4px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "50%",
                  transition: "background-color 0.2s"
                }}
                className="history-toggle-arrow"
                aria-label={showTtsHistory ? tr("Hide TTS outputs") : tr("Show TTS outputs")}
                aria-expanded={showTtsHistory}
                aria-controls="sidebar-tts-history"
                title={showTtsHistory ? tr("Hide TTS Outputs") : tr("Show TTS Outputs")}
              >
                {showTtsHistory ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              )}
            </div>

            {showTtsHistory && plugins?.ttsHistory?.enabled !== false && (
              <div
                id="sidebar-tts-history"
                className="sidebar-history-list"
                style={{
                  paddingLeft: "14px",
                  marginTop: "6px",
                  marginBottom: "6px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  maxHeight: "220px",
                  overflowY: "auto",
                  borderLeft: "2px solid var(--border-color)"
                }}
              >
                {ttsOutputs.length === 0 ? (
                  <div style={{ padding: "8px 12px", fontSize: "0.78rem", color: "var(--md-sys-color-outline)", opacity: 0.8 }}>
                    {tr("No saved audio")}
                  </div>
                ) : (
                  ttsOutputs.map((item) => {
                    const itemId = item.filename || item.metadata || item.audioFile;
                    const isActive = selectedTtsOutput && (selectedTtsOutput.filename || selectedTtsOutput.metadata || selectedTtsOutput.audioFile) === itemId;
                    const title = item.displayName || item.text || item.audioFile || item.filename || tr("TTS Output");
                    const date = formatSidebarDate(item.modifiedAt || item.createdAt);
                    return (
                      <div
                        key={itemId}
                        style={{
                          display: "flex",
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          borderRadius: "var(--md-shape-corner-small)",
                          fontSize: "0.78rem",
                          background: isActive ? "var(--md-sys-color-secondary-container)" : "transparent",
                          color: isActive ? "var(--md-sys-color-on-secondary-container)" : "var(--md-sys-color-on-surface-variant)",
                          border: isActive ? "1px solid var(--md-sys-color-outline-variant)" : "1px solid transparent",
                          transition: "background 0.2s"
                        }}
                        className="sidebar-history-item"
                      >
                        <button
                          type="button"
                          className="sidebar-history-open"
                          onClick={() => {
                            setSelectedTtsOutput(item);
                            navigate("tts");
                          }}
                          aria-current={isActive ? "page" : undefined}
                          title={title}
                        >
                          <div style={{ display: "flex", flexDirection: "column", gap: "2px", flex: 1, minWidth: 0 }}>
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: isActive ? 600 : 400 }}>
                              {title}
                            </span>
                            {date && (
                              <span style={{ fontSize: "0.68rem", color: "var(--md-sys-color-on-surface-variant)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {date}
                              </span>
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => deleteHistoryItem(e, () => onDeleteTtsOutput?.(item, e))}
                          style={{
                            background: "none",
                            border: "none",
                            color: "var(--md-sys-color-outline)",
                            cursor: "pointer",
                            padding: "2px",
                            marginLeft: "6px",
                            display: "flex",
                            alignItems: "center"
                          }}
                          className="sidebar-history-delete"
                          aria-label={`${tr("Delete TTS Output")} ${title}`}
                          title={tr("Delete TTS Output")}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
          )}

          {videoEnabled && (
            <div
              className={`nav-item ${activeTab === "video" ? "active" : ""}`}
              role="button"
              tabIndex={0}
              aria-current={activeTab === "video" ? "page" : undefined}
              onClick={() => navigate("video")}
              onKeyDown={(event) => activateNavKey(event, "video")}
            >
              <Clapperboard size={20} />
              <span>{t("nav.video")}</span>
            </div>
          )}

          {plugins?.musicGeneration?.enabled !== false && (
            <div
              className={`nav-item ${activeTab === "music" ? "active" : ""}`}
              role="button"
              tabIndex={0}
              aria-current={activeTab === "music" ? "page" : undefined}
              onClick={() => navigate("music")}
              onKeyDown={(event) => activateNavKey(event, "music")}
            >
              <Music size={20} />
              <span>{t("nav.music")}</span>
            </div>
          )}

          <div
            className={`nav-item ${activeTab === "gallery" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "gallery" ? "page" : undefined}
            onClick={() => navigate("gallery")}
            onKeyDown={(event) => activateNavKey(event, "gallery")}
          >
            <Images size={20} />
            <span>{t("nav.gallery")}</span>
          </div>

          {plugins?.studioControl?.enabled !== false && (
          <div
            className={`nav-item ${activeTab === "control" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "control" ? "page" : undefined}
            onClick={() => navigate("control")}
            onKeyDown={(event) => activateNavKey(event, "control")}
          >
            <Gauge size={20} />
            <span>{t("nav.control")}</span>
          </div>
          )}

          <div
            className={`nav-item ${activeTab === "models" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "models" ? "page" : undefined}
            onClick={() => navigate("models")}
            onKeyDown={(event) => activateNavKey(event, "models")}
          >
            <FolderDown size={20} />
            <span>{t("nav.models")}</span>
          </div>

          <div
            className={`nav-item ${activeTab === "server" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "server" ? "page" : undefined}
            onClick={() => navigate("server")}
            onKeyDown={(event) => activateNavKey(event, "server")}
          >
            <Server size={20} />
            <span>{t("nav.server")}</span>
          </div>

          <div
            className={`nav-item ${activeTab === "terminal" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "terminal" ? "page" : undefined}
            onClick={() => navigate("terminal")}
            onKeyDown={(event) => activateNavKey(event, "terminal")}
          >
            <Terminal size={20} />
            <span>{t("nav.terminal")}</span>
          </div>

          <div
            className={`nav-item ${activeTab === "install" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "install" ? "page" : undefined}
            onClick={() => navigate("install")}
            onKeyDown={(event) => activateNavKey(event, "install")}
          >
            <PackageCheck size={20} />
            <span>{t("nav.install")}</span>
          </div>

          <div
            className={`nav-item ${activeTab === "plugins" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "plugins" ? "page" : undefined}
            onClick={() => navigate("plugins")}
            onKeyDown={(event) => activateNavKey(event, "plugins")}
          >
            <Puzzle size={20} />
            <span>{t("nav.plugins")}</span>
          </div>

          <div
            className={`nav-item ${activeTab === "code" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "code" ? "page" : undefined}
            onClick={() => navigate("code")}
            onKeyDown={(event) => activateNavKey(event, "code")}
          >
            <Code2 size={20} />
            <span>{t("nav.code")}</span>
          </div>

          {plugins?.agents?.enabled !== false && (
            <div
              className={`nav-item ${activeTab === "agents" ? "active" : ""}`}
              role="button"
              tabIndex={0}
              aria-current={activeTab === "agents" ? "page" : undefined}
              onClick={() => navigate("agents")}
              onKeyDown={(event) => activateNavKey(event, "agents")}
            >
              <Bot size={20} />
              <span>{t("nav.agents")}</span>
            </div>
          )}

          <div
            className={`nav-item ${activeTab === "agent-studio" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "agent-studio" ? "page" : undefined}
            onClick={() => navigate("agent-studio")}
            onKeyDown={(event) => activateNavKey(event, "agent-studio")}
          >
            <BrainCircuit size={20} />
            <span>{t("nav.studioAgent")}</span>
          </div>

          <div
            className={`nav-item ${activeTab === "settings" ? "active" : ""}`}
            role="button"
            tabIndex={0}
            aria-current={activeTab === "settings" ? "page" : undefined}
            onClick={() => navigate("settings")}
            onKeyDown={(event) => activateNavKey(event, "settings")}
          >
            <Settings size={20} />
            <span>{t("nav.settings")}</span>
          </div>

          {onOpenHelp && (
            <div
              className="nav-item"
              role="button"
              tabIndex={0}
              onClick={onOpenHelp}
              onKeyDown={(event) => activateHistoryKey(event, onOpenHelp)}
            >
              <HelpCircle size={20} />
              <span>{t("nav.help")}</span>
            </div>
          )}

          {onOpenShortcuts && (
            <div
              className="nav-item"
              role="button"
              tabIndex={0}
              onClick={onOpenShortcuts}
              onKeyDown={(event) => activateHistoryKey(event, onOpenShortcuts)}
            >
              <Keyboard size={20} />
              <span>{t("nav.shortcuts")}</span>
            </div>
          )}
        </nav>
      </div>

      {/* Sidebar Footer with Host Telemetry System Specs */}
      <div className="sidebar-footer">
        <div className="sidebar-specs-header">
          <Terminal size={12} />
          <span>{t("sidebar.hostSpecs")}</span>
        </div>
        <div className="sidebar-specs-item" title={specs.cpu_name}>
          CPU: {specs.cpu_name}
        </div>
        <div className="sidebar-specs-item" title={specs.gpu_name}>
          GPU: {specs.gpu_name}
        </div>
        <div className="sidebar-specs-item">
          {tr("Memory")}: {specs.ram_total_gb.toFixed(0)} GB RAM ({specs.cpu_cores_physical} {tr("Cores")})
        </div>
        <div className="sidebar-specs-os">
          OS: {specs.os_name}
        </div>
        <div className="sidebar-specs-os" title={t("sidebar.studioVersion")}>
          {t("sidebar.studio")} {studioVersion || "—"}
        </div>
      </div>
    </div>
  );
}

export default memo(Sidebar);
