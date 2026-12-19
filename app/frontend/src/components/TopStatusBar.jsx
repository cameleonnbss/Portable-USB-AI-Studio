/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useRef, useEffect } from "react";
import { Square, RefreshCw, Sun, Moon, Palette, Check, PanelLeftClose, PanelLeft, Search, Play } from "lucide-react";
import { THEMES } from "../themes";
import { tr, useLanguage } from "../i18n";
import ActivityCenter from "./ActivityCenter";
import { focusMenuItem, handleMenuNavigation, menuOpenIndex } from "../utils/menuKeys.mjs";

const truncateModelName = (name) => {
  if (!name || typeof name !== "string") return "";
  let cleanName = name;
  if (name.includes("--")) {
    const parts = name.split("--");
    cleanName = parts[parts.length - 1];
  }
  if (cleanName.length > 25) {
    return cleanName.substring(0, 22) + "...";
  }
  return cleanName;
};

function TopStatusBar({ 
  telemetry, 
  activeModel, 
  isLlmLoaded = false, 
  theme, 
  setTheme,
  sidebarVisible,
  onToggleSidebar,
  toggleRef = null,
  onOpenPalette = null,
  showTheme = true,
  onNavigate = null,
  engine = null,
  llmStatus = null,
  health = null,
  serverOffline = false,
  onStopLlm = null,
  onStartLlm = null,
  isLlmBusy = false,
  onStopGeneration = null
}) {
  useLanguage();
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const menuRef = useRef(null);
  const themeTriggerRef = useRef(null);
  const themeMenuListRef = useRef(null);
  const themeFocusKeyRef = useRef("ArrowDown");

  // 1.91.0 — opening the theme menu moves focus on the active theme (or the
  // first one); ArrowUp opens on the last theme.
  useEffect(() => {
    if (!showThemeMenu) return undefined;
    const timer = setTimeout(() => {
      const menu = themeMenuListRef.current;
      if (!menu) return;
      focusMenuItem(menu, menuOpenIndex(menu, themeFocusKeyRef.current));
      themeFocusKeyRef.current = "ArrowDown";
    }, 0);
    return () => clearTimeout(timer);
  }, [showThemeMenu]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowThemeMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const formatGb = (value, { allowZero = false } = {}) => {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return "--";
    if (number === 0 && !allowZero) return "--";
    return number.toFixed(number >= 10 ? 0 : 1);
  };

  const llmReady = Boolean(llmStatus?.ready);
  const llmRunning = Boolean(llmStatus?.running || llmReady);
  const serverMuted = Boolean(serverOffline || health?.reachable === false);
  const healthLevel = serverMuted
    ? "red"
    : !llmReady
      ? "red"
      : engine?.state === "loading" || llmStatus?.running && !llmReady
        ? "warn"
        : "ok";
  const healthLabel = serverMuted
    ? tr("Server not responding")
    : !llmReady
      ? tr("Model unloaded")
      : healthLevel === "warn"
        ? tr("Starting")
        : tr("Healthy");
  const latencyMs = Number(health?.latencyMs);
  const hasLatency = !serverMuted && health?.latencyMs !== null && health?.latencyMs !== undefined && Number.isFinite(latencyMs) && latencyMs >= 0;
  const latencyLabel = hasLatency ? `${Math.round(latencyMs)} ms` : serverMuted ? tr("No answer") : "-- ms";
  const ramUsed = Number(telemetry?.ram_used_gb);
  const ramTotal = Number(telemetry?.ram_total_gb);
  const hasRam = Number.isFinite(ramUsed) && ramUsed >= 0 && Number.isFinite(ramTotal) && ramTotal > 0;
  const memoryLabel = hasRam ? `${ramUsed.toFixed(1)}/${ramTotal.toFixed(1)} GB` : "";
  const healthTitle = `${tr("Health")}: ${healthLabel} · ${tr("Response time")}: ${latencyLabel}${memoryLabel ? ` · ${tr("Memory used")}: ${memoryLabel}` : ""}`;
  const llmPort = Number(llmStatus?.port) || null;
  const engineModelName = llmStatus?.model || engine?.model || activeModel || (typeof isLlmLoaded === "string" ? isLlmLoaded : "");
  const engineState = engine?.state || (llmReady ? "ready" : llmRunning ? "loading" : "idle");
  const stateLabel = engineState === "generating"
    ? tr("Generating")
    : engineState === "loading"
      ? tr("Starting")
      : engineState === "error"
        ? tr("Engine error")
        : llmReady
          ? tr("Running")
          : tr("Server stopped");

  const getStatusClass = () => {
    if (engineState === "generating") return "status-indicator generating";
    if (engineState === "loading") return "status-indicator busy";
    if (engineState === "error") return "status-indicator error";
    if (llmReady) return "status-indicator";
    return "status-indicator offline";
  };

  const isDark = (theme || "dark").startsWith("dark");

  return (
    <div className="top-status-bar">
      <div className="top-status-left">
        <button
          ref={toggleRef}
          onClick={onToggleSidebar}
          className="sidebar-toggle-btn"
          title={sidebarVisible ? tr("Collapse Sidebar") : tr("Expand Sidebar (Ctrl+B)")}
          aria-label={sidebarVisible ? tr("Collapse sidebar") : tr("Expand sidebar")}
          type="button"
        >
          {sidebarVisible ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
        </button>

        {onOpenPalette && (
          <button
            type="button"
            onClick={onOpenPalette}
            className="sidebar-toggle-btn top-palette-btn"
            title={tr("Search tabs and commands (Ctrl+Shift+K)")}
            aria-label={tr("Open the command palette")}
          >
            <Search size={18} />
          </button>
        )}
      </div>

      <div className="current-model-info local-server-info" role="status" aria-live="polite">
          <div className={getStatusClass()}></div>
          <span className="local-server-title">{tr("Local server")}</span>
          <span className={`local-server-state ${llmReady ? "ready" : llmRunning ? "busy" : "offline"}`}>
            {stateLabel}
          </span>
          {llmPort && <span className="local-server-port">:{llmPort}</span>}
          {engineModelName && (
            <span
              className="engine-model-name"
              style={{ color: "var(--md-sys-color-primary)", fontWeight: 700 }}
              title={engineModelName}
            >
              {truncateModelName(engineModelName)}
            </span>
          )}
          {llmRunning ? (
            <button
              type="button"
              className="local-server-action"
              onClick={onStopLlm}
              disabled={isLlmBusy || !onStopLlm}
              title={tr("Stop the local model server")}
            >
              {isLlmBusy ? <RefreshCw className="progress-spinner" size={11} /> : <Square size={11} />}
              <span>{tr("Stop")}</span>
            </button>
          ) : (
            <button
              type="button"
              className="local-server-action"
              onClick={onStartLlm}
              disabled={isLlmBusy || !engineModelName || !onStartLlm}
              title={engineModelName ? tr("Start the local model server") : tr("Load a text model first")}
            >
              {isLlmBusy ? <RefreshCw className="progress-spinner" size={11} /> : <Play size={11} />}
              <span>{tr("Start")}</span>
            </button>
          )}
          {engineState === "generating" && onStopGeneration && (
            <button
              type="button"
              className="engine-stop-btn"
              onClick={onStopGeneration}
              title={tr("Stop the generation and keep the text already written")}
            >
              <Square size={11} />
              <span>{tr("Stop")}</span>
            </button>
          )}
      </div>

      <div className="telemetry-group" style={{ position: "relative" }}>
        <ActivityCenter onNavigate={onNavigate} />

        {showTheme && (
        <>
        <button
          type="button"
          className="theme-toggle-btn"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          title={isDark ? tr("Switch to light theme") : tr("Switch to dark theme")}
          aria-label={isDark ? tr("Switch to light theme") : tr("Switch to dark theme")}
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div ref={menuRef} style={{ position: "relative", display: "inline-block" }}>
          <button
            type="button"
            ref={themeTriggerRef}
            className={`theme-toggle-btn ${showThemeMenu ? "active" : ""}`}
            onClick={() => {
              themeFocusKeyRef.current = "ArrowDown";
              setShowThemeMenu(!showThemeMenu);
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              themeFocusKeyRef.current = event.key;
              setShowThemeMenu(true);
            }}
            title={tr("Choose a custom color theme")}
            aria-label={tr("Choose a custom color theme")}
            aria-haspopup="menu"
            aria-expanded={showThemeMenu}
            style={{ marginRight: "12px" }}
          >
            <Palette size={18} />
          </button>
          
          {showThemeMenu && (
            <div
              ref={themeMenuListRef}
              className="theme-dropdown-menu"
              role="menu"
              aria-label={tr("Select Theme")}
              onKeyDown={(event) => {
                const menu = event.currentTarget;
                handleMenuNavigation(event, menu, {
                  onClose: () => {
                    setShowThemeMenu(false);
                    themeFocusKeyRef.current = "ArrowDown";
                  },
                  trigger: themeTriggerRef.current,
                });
              }}
            >
              <div className="theme-dropdown-header" aria-hidden="true">{tr("Select Theme")}</div>
              <div className="theme-dropdown-divider" aria-hidden="true"></div>
              {THEMES.map((t) => {
                const isActive = theme === t.id;
                return (
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    key={t.id}
                    className={`theme-dropdown-item ${isActive ? "active" : ""}`}
                    onClick={() => {
                      setTheme(t.id);
                      setShowThemeMenu(false);
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%" }}>
                      <div style={{ display: "flex", gap: "2px" }}>
                        <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: t.primary }} />
                        <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: t.secondary }} />
                      </div>
                      <span className="theme-name-text">{t.name}</span>
                      {isActive && <Check size={12} style={{ marginLeft: "auto", color: "var(--md-sys-color-primary)" }} />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        </>
        )}

        {/* CPU Telemetry Chip */}
        <div className="telemetry-chip" title={tr("CPU Utilization")}>
          <span>CPU: {Number.isFinite(Number(telemetry.cpu_usage)) ? telemetry.cpu_usage : "--"}%</span>
        </div>

        {/* Health: response time, readable memory and a clear red light */}
        <div
          className={`telemetry-chip health-chip ${healthLevel}`}
          role="status"
          title={healthTitle}
          aria-label={healthTitle}
          data-health={healthLevel}
        >
          <span className={`health-dot ${healthLevel}`} aria-hidden="true" />
          {healthLevel !== "ok" && <span className="health-state">{healthLabel}</span>}
          <span className="health-latency">{latencyLabel}</span>
          {hasRam && <span className="health-memory">RAM {memoryLabel}</span>}
        </div>

        {/* GPU VRAM Telemetry Chip */}
        {telemetry.vram_total_gb > 0 && (
          <div className="telemetry-chip" title={`${telemetry.gpu_name} VRAM`}>
            <span>VRAM: {formatGb(telemetry.vram_used_gb, { allowZero: true })} / {formatGb(telemetry.vram_total_gb)} GB</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(TopStatusBar);
