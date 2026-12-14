/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useRef, useEffect } from "react";
import { Square, RefreshCw, Sun, Moon, Palette, Check, PanelLeftClose, PanelLeft, Search } from "lucide-react";
import { THEMES } from "../themes";
import { tr, useLanguage } from "../i18n";
import ActivityCenter from "./ActivityCenter";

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
  serverRunning, 
  activeModel, 
  isLlmLoaded = false, 
  onStopServer, 
  isStoppingServer = false, 
  theme, 
  setTheme,
  sidebarVisible,
  onToggleSidebar,
  onOpenPalette = null,
  showTheme = true,
  onNavigate = null,
  engine = null,
  onStopGeneration = null
}) {
  useLanguage();
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const menuRef = useRef(null);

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

  const isCloudModel = typeof isLlmLoaded === "string" && isLlmLoaded.startsWith("Cloud:");
  const cloudModelName = isCloudModel ? isLlmLoaded.slice("Cloud:".length).trim() : "";

  const ENGINE_LABELS = {
    idle: tr("No model loaded"),
    loading: tr("Model loading"),
    ready: tr("Ready"),
    generating: tr("Generating"),
    error: tr("Engine error"),
  };

  const getStatusText = () => {
    if (engine?.state) return ENGINE_LABELS[engine.state] || ENGINE_LABELS.idle;
    if (isCloudModel) return tr("Cloud API");
    if (isLlmLoaded) return tr("Model Loaded (Text)");
    if (activeModel) return tr("Model Loaded (Image)");
    if (serverRunning) return tr("Server Active");
    return tr("Local Mode");
  };

  const getStatusClass = () => {
    if (engine?.state === "generating") return "status-indicator generating";
    if (engine?.state === "loading") return "status-indicator busy";
    if (engine?.state === "error") return "status-indicator error";
    if (engine?.state === "ready") return "status-indicator";
    if (engine?.state === "idle") return "status-indicator offline";
    if (activeModel || isLlmLoaded) return "status-indicator";
    if (serverRunning) return "status-indicator busy";
    return "status-indicator offline";
  };

  const engineModelName = engine?.model || activeModel || cloudModelName || (typeof isLlmLoaded === "string" ? isLlmLoaded : "");

  const isDark = (theme || "dark").startsWith("dark");

  return (
    <div className="top-status-bar">
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <button
          onClick={onToggleSidebar}
          className="sidebar-toggle-btn"
          title={sidebarVisible ? tr("Collapse Sidebar") : tr("Expand Sidebar (Ctrl+B)")}
          aria-label={sidebarVisible ? tr("Collapse sidebar") : tr("Expand sidebar")}
        >
          {sidebarVisible ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
        </button>

        {onOpenPalette && (
          <button
            onClick={onOpenPalette}
            className="sidebar-toggle-btn top-palette-btn"
            title={tr("Search tabs and commands (Ctrl+Shift+K)")}
            aria-label={tr("Open the command palette")}
          >
            <Search size={18} />
          </button>
        )}

        <div className="current-model-info">
          <div className={getStatusClass()}></div>
          <span style={{ fontWeight: 600, fontSize: "0.95rem" }}>
            {getStatusText()}
          </span>
          {engineModelName && (
            <>
              <span style={{ color: "var(--md-sys-color-outline-variant)" }}>|</span>
              <span
                className="engine-model-name"
                style={{ color: "var(--md-sys-color-primary)", fontWeight: 700 }}
                title={engineModelName}
              >
                {truncateModelName(engineModelName)}
              </span>
            </>
          )}
          {engine?.state === "generating" && onStopGeneration && (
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
      </div>

      <div className="telemetry-group" style={{ position: "relative" }}>
        <ActivityCenter onNavigate={onNavigate} />

        {showTheme && (
        <>
        <button
          className="theme-toggle-btn"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          title={isDark ? tr("Switch to light theme") : tr("Switch to dark theme")}
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div ref={menuRef} style={{ position: "relative", display: "inline-block" }}>
          <button
            className={`theme-toggle-btn ${showThemeMenu ? "active" : ""}`}
            onClick={() => setShowThemeMenu(!showThemeMenu)}
            title={tr("Choose a custom color theme")}
            style={{ marginRight: "12px" }}
          >
            <Palette size={18} />
          </button>
          
          {showThemeMenu && (
            <div className="theme-dropdown-menu">
              <div className="theme-dropdown-header">{tr("Select Theme")}</div>
              <div className="theme-dropdown-divider"></div>
              {THEMES.map((t) => {
                const isActive = theme === t.id;
                return (
                  <button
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

        {serverRunning && (
          <button
            className="m3-btn m3-btn-error"
            style={{ height: "34px", padding: "0 14px" }}
            onClick={onStopServer}
            disabled={isStoppingServer}
            title={tr("Stop local model server")}
          >
            {isStoppingServer ? <RefreshCw className="progress-spinner" size={14} /> : <Square size={14} />}
            <span>{isStoppingServer ? tr("Stopping") : tr("Stop Server")}</span>
          </button>
        )}

        {/* CPU Telemetry Chip */}
        <div className="telemetry-chip" title={tr("CPU Utilization")}>
          <span>CPU: {Number.isFinite(Number(telemetry.cpu_usage)) ? telemetry.cpu_usage : "--"}%</span>
        </div>

        {/* RAM Telemetry Chip */}
        <div className="telemetry-chip" title={tr("System Memory Usage")}>
          <span>RAM: {formatGb(telemetry.ram_used_gb)} / {formatGb(telemetry.ram_total_gb)} GB</span>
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
