/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, CornerDownLeft, Command } from "lucide-react";
import { tr, useLanguage } from "../i18n";

// Quick switcher for every tab and action in the studio (Ctrl/Cmd + K).
// Keyboard-first: type to filter, ↑/↓ to move, Enter to run, Escape to close.
export default function CommandPalette({ open, onClose, items = [], placeholder = "" }) {
  useLanguage();
  const searchPlaceholder = placeholder || tr("Search tabs and commands…");
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setQuery("");
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      `${item.label || ""} ${item.hint || ""} ${item.keywords || ""}`.toLowerCase().includes(needle),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) => (results.length ? Math.min(index + 1, results.length - 1) : 0));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) => Math.max(index - 1, 0));
      } else if (event.key === "Enter") {
        event.preventDefault();
        const item = results[activeIndex];
        if (item && typeof item.run === "function") {
          onClose();
          item.run();
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, results, activeIndex, onClose]);

  useEffect(() => {
    const active = listRef.current?.querySelector('[data-active="true"]');
    if (active && typeof active.scrollIntoView === "function") {
      active.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, results]);

  if (!open) return null;

  return (
    <div
      className="palette-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="palette" role="dialog" aria-modal="true" aria-label={tr("Command palette")}>
        <div className="palette-search">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={tr("Search tabs and commands")}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="palette-kbd">ESC</kbd>
        </div>

        <div className="palette-results" role="listbox" ref={listRef}>
          {results.length === 0 && <div className="palette-empty">{tr("No matching tab or command")}</div>}
          {results.map((item, index) => {
            const Icon = item.icon || Command;
            const isActive = index === activeIndex;
            return (
              <button
                key={item.id || `${item.label}-${index}`}
                type="button"
                role="option"
                aria-selected={isActive}
                data-active={isActive ? "true" : "false"}
                className={`palette-item ${isActive ? "active" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => {
                  onClose();
                  if (typeof item.run === "function") item.run();
                }}
              >
                <span className="palette-item-icon">
                  <Icon size={16} />
                </span>
                <span className="palette-item-text">
                  <span className="palette-item-label">{item.label}</span>
                  {item.hint && <span className="palette-item-hint">{item.hint}</span>}
                </span>
                {item.shortcut && <kbd className="palette-kbd">{item.shortcut}</kbd>}
              </button>
            );
          })}
        </div>

        <div className="palette-footer">
          <span>
            <kbd className="palette-kbd">↑</kbd>
            <kbd className="palette-kbd">↓</kbd> {tr("navigate")}
          </span>
          <span>
            <CornerDownLeft size={12} /> {tr("open")}
          </span>
          <span>
            <kbd className="palette-kbd">Ctrl</kbd>+<kbd className="palette-kbd">K</kbd> {tr("toggle")}
          </span>
        </div>
      </div>
    </div>
  );
}
