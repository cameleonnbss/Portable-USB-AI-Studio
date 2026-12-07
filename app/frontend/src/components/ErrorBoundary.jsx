/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React from "react";
import { AlertTriangle, RotateCcw, Copy, Check } from "lucide-react";

// Catches rendering errors from any tab so one broken component can never leave
// the studio with a blank screen: the user still gets the error and a recovery
// path instead of a silent white page.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null, copied: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Uncensored AI Studio crashed:", error, info);
    this.setState({ info });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleCopy = async () => {
    const { error, info } = this.state;
    const details = [
      `Error: ${error?.message || String(error)}`,
      error?.stack ? `\nStack:\n${error.stack}` : "",
      info?.componentStack ? `\nComponent stack:${info.componentStack}` : "",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(details);
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 1800);
    } catch (_) {}
  };

  render() {
    const { error, info, copied } = this.state;
    if (!error) return this.props.children;

    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          background: "#0f172a",
          color: "#f8fafc",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        <div
          style={{
            maxWidth: "760px",
            width: "100%",
            background: "#111c33",
            border: "1px solid #24344f",
            borderRadius: "18px",
            padding: "28px",
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.45)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "10px" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "38px",
                height: "38px",
                borderRadius: "12px",
                background: "rgba(248, 113, 113, 0.16)",
                color: "#fca5a5",
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={20} />
            </span>
            <div>
              <h1 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700 }}>The studio hit an unexpected error</h1>
              <p style={{ margin: "2px 0 0", fontSize: "0.85rem", opacity: 0.75 }}>
                Your models, settings and saved outputs are safe. Reload to continue.
              </p>
            </div>
          </div>

          <pre
            style={{
              margin: "18px 0",
              padding: "14px",
              borderRadius: "12px",
              background: "#0b1424",
              border: "1px solid #1e2c44",
              color: "#fca5a5",
              fontSize: "0.78rem",
              lineHeight: 1.5,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              maxHeight: "240px",
              overflow: "auto",
            }}
          >
            {error?.message || String(error)}
            {info?.componentStack ? `\n${info.componentStack.trim()}` : ""}
          </pre>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "11px 18px",
                borderRadius: "999px",
                border: "none",
                background: "#60a5fa",
                color: "#0b1120",
                fontWeight: 700,
                fontSize: "0.85rem",
                cursor: "pointer",
              }}
            >
              <RotateCcw size={16} />
              Reload studio
            </button>
            <button
              type="button"
              onClick={this.handleCopy}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "11px 18px",
                borderRadius: "999px",
                border: "1px solid #2f4567",
                background: "transparent",
                color: "#cbd5f5",
                fontWeight: 600,
                fontSize: "0.85rem",
                cursor: "pointer",
              }}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? "Copied" : "Copy error details"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
