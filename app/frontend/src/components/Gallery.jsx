/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo, useState, useEffect, useCallback, useRef } from "react";
import { Images, RefreshCw, Trash2, Search, X, Download, LoaderCircle, ImageOff } from "lucide-react";
import { listGeneratedOutputs, deleteGeneratedOutputs, saveOutputThumbnail } from "../services/api";
import { makeThumbnailDataUrl } from "../utils/thumbnail";
import { trapFocus } from "../utils/focusTrap.mjs";
import { currentLanguage, tr, useLanguage } from "../i18n";

// The grid renders in pages, so a folder with 800 images does not create 800
// cards at once. The sentinel at the bottom asks for the next page on scroll.
const PAGE = 48;
// One canvas upload per image per session, even if the card remounts.
const attemptedThumbs = new Set();
const DATE_LOCALES = { fr: "fr-FR", es: "es-ES", de: "de-DE", it: "it-IT", pt: "pt-BR", ar: "ar", zh: "zh-CN", ja: "ja-JP" };

function LazyImage({ item, onOpen }) {
  const holderRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [src, setSrc] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Only set a src when the card is near the viewport. `loading="lazy"` alone
  // still lets the browser start many requests on a long grid.
  useEffect(() => {
    const node = holderRef.current;
    if (!node) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "300px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (visible) setSrc(item.thumbUrl || item.url);
  }, [visible, item.thumbUrl, item.url]);

  const handleError = () => {
    if (src !== item.url) {
      setSrc(item.url);
      return;
    }
    setFailed(true);
  };

  const handleLoad = () => {
    setLoaded(true);
    // No cached thumbnail (ffmpeg missing, or an image from an older version):
    // the full image is on screen now, so make a small one and cache it. The
    // next visit loads the thumbnail instead.
    if (src === item.url && item.thumbUrl && item.filename && !attemptedThumbs.has(item.filename)) {
      attemptedThumbs.add(item.filename);
      makeThumbnailDataUrl(item.url)
        .then((dataUrl) => (dataUrl ? saveOutputThumbnail(item.filename, dataUrl) : null))
        .then((result) => {
          if (result?.ok) setSrc(`${item.thumbUrl}&v=${Date.now()}`);
        })
        .catch(() => {});
    }
  };

  return (
    <div className="gallery-thumb-frame" ref={holderRef}>
      {!loaded && !failed && <span className="gallery-thumb-skeleton" aria-hidden="true" />}
      {failed ? (
        <span className="gallery-thumb-failed"><ImageOff size={18} /> {tr("No preview")}</span>
      ) : (
        <img
          src={src || undefined}
          alt={item.prompt || tr("generated image")}
          loading="lazy"
          decoding="async"
          className={`gallery-thumb-img ${loaded ? "loaded" : ""}`}
          onClick={(event) => onOpen(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onOpen(event.currentTarget);
            }
          }}
          onLoad={handleLoad}
          onError={handleError}
          role="button"
          tabIndex={0}
          aria-label={`${tr("Open full size")}: ${item.prompt || tr("generated image")}`}
        />
      )}
    </div>
  );
}

function Gallery({ showAlert = async () => {} }) {
  // Subscribes to the interface language, so these labels switch instantly.
  useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const [selected, setSelected] = useState(new Set());
  const [lightbox, setLightbox] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const sentinelRef = useRef(null);
  const lightboxRef = useRef(null);
  const lightboxCloseRef = useRef(null);
  const lightboxOpenerRef = useRef(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await listGeneratedOutputs();
      if (!Array.isArray(list)) throw new Error(tr("The local server returned an invalid gallery response."));
      setItems(list);
      setSelected((prev) => {
        if (prev.size === 0) return prev;
        const stillThere = new Set(list.map((item) => item.url));
        return new Set([...prev].filter((url) => stillThere.has(url)));
      });
    } catch (err) {
      setItems([]);
      setError(err?.message || tr("Could not load the gallery from the local server."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const openLightbox = useCallback((item, opener) => {
    lightboxOpenerRef.current = opener || (typeof document !== "undefined" ? document.activeElement : null);
    setLightbox(item);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightbox(null);
    const opener = lightboxOpenerRef.current;
    lightboxOpenerRef.current = null;
    if (opener && typeof opener.focus === "function" && document.contains(opener)) {
      setTimeout(() => {
        if (document.querySelector(".app-dialog")) return;
        try { opener.focus(); } catch (_) {}
      }, 0);
    }
  }, []);

  // 1.94.0 — focus starts on Close, Tab stays in the preview, Escape closes
  // it and focus returns to the thumbnail that opened it.
  useEffect(() => {
    if (!lightbox) return undefined;
    const timer = setTimeout(() => lightboxCloseRef.current?.focus(), 30);
    const onKeyDown = (event) => {
      if (document.querySelector(".app-dialog")) return;
      if (event.key === "Tab") {
        trapFocus(event, lightboxRef.current);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [lightbox, closeLightbox]);

  const models = [...new Set(items.map((i) => i.model || "unknown").filter(Boolean))].sort();
  const filtered = items.filter((i) => {
    if (modelFilter !== "all" && (i.model || "unknown") !== modelFilter) return false;
    if (query) {
      const q = query.toLowerCase();
      const hay = `${i.prompt || ""} ${i.model || ""} ${i.seed ?? ""} ${i.filename || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // A new search or a refresh starts at the first page again.
  useEffect(() => { setLimit(PAGE); }, [query, modelFilter, items.length]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || limit >= filtered.length || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setLimit((current) => Math.min(current + PAGE, filtered.length));
      }
    }, { rootMargin: "400px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [limit, filtered.length]);

  const shown = filtered.slice(0, limit);

  const toggleSelect = (url) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(url)) n.delete(url); else n.add(url);
      return n;
    });
  };

  const removeSelected = async () => {
    if (selected.size === 0) return;
    const toDelete = items.filter((i) => selected.has(i.url));
    setDeleting(true);
    try {
      await deleteGeneratedOutputs(toDelete);
      setSelected(new Set());
      await refresh();
      const message = tr(toDelete.length === 1 ? "{count} image removed from the USB drive." : "{count} images removed from the USB drive.").replace("{count}", toDelete.length);
      showAlert({ title: tr("Deleted"), message });
    } catch (err) {
      showAlert({ title: tr("Delete Failed"), message: err.message || String(err), danger: true });
    } finally {
      setDeleting(false);
    }
  };

  const fmtDate = (iso) => {
    try {
      return new Date(iso).toLocaleString(DATE_LOCALES[currentLanguage()] || undefined);
    } catch (_) {
      return "";
    }
  };

  return (
    <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, height: "100%", overflow: "hidden" }}>
      <div>
        <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <Images size={20} color="var(--md-sys-color-primary)" /> {tr("Gallery")}
        </h2>
        <p style={{ color: "var(--md-sys-color-on-surface-variant)", margin: "4px 0 0" }}>
          {tr("Every image generated by the studio, stored in app/outputs. Search, filter by model, view and delete.")}
        </p>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--md-sys-color-surface-container-low)", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: 8, padding: "4px 10px", flex: 1, minWidth: 200 }}>
          <Search size={15} style={{ color: "var(--md-sys-color-outline)" }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("Search by prompt, model, seed…")}
            aria-label={tr("Search the gallery")}
            style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "inherit", fontSize: 13 }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={tr("Clear search")}
              title={tr("Clear search")}
              style={{ background: "none", border: "none", padding: 0, display: "flex", alignItems: "center", cursor: "pointer", color: "var(--md-sys-color-outline)" }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <select aria-label={tr("Filter by model")} value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} style={{ height: 32, fontSize: 12, background: "var(--md-sys-color-surface-container-low)", color: "inherit", border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: 8, padding: "0 8px" }}>
          <option value="all">{tr("All models")}</option>
          {models.map((m) => <option key={m} value={m}>{m === "unknown" ? tr("unknown") : m}</option>)}
        </select>
        <button className="m3-btn m3-btn-outlined" onClick={refresh} disabled={loading} style={{ display: "flex", gap: 5, alignItems: "center", height: 32, fontSize: 12 }}>
          <RefreshCw size={13} className={loading ? "progress-spinner" : ""} /> {tr("Refresh")}
        </button>
        <button className="m3-btn m3-btn-tonal" onClick={removeSelected} disabled={selected.size === 0 || deleting} style={{ display: "flex", gap: 5, alignItems: "center", height: 32, fontSize: 12 }}>
          {deleting ? <LoaderCircle size={13} className="progress-spinner" /> : <Trash2 size={13} />} {tr("Delete")} ({selected.size})
        </button>
      </div>

      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "var(--md-sys-color-error)", background: "rgba(211,47,47,0.08)", border: "1px solid rgba(211,47,47,0.3)", borderRadius: 8, padding: "8px 10px" }}>
          <span style={{ flex: 1 }}>{error}</span>
          <button type="button" className="m3-btn m3-btn-outlined" onClick={refresh} style={{ height: 26, fontSize: 11 }}>{tr("Retry")}</button>
        </div>
      )}

      <div style={{ flex: 1, overflow: "auto" }}>
        {loading ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-on-surface-variant)" }}>
            <LoaderCircle size={16} className="progress-spinner" /> {tr("Loading gallery…")}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ color: "var(--md-sys-color-on-surface-variant)", fontSize: 13, padding: 24, textAlign: "center" }}>
            {items.length === 0 ? tr("No images yet — generate some in the Image tab first.") : tr("Nothing matches your search.")}
          </div>
        ) : (
          <>
            <div className="gallery-page-grid">
              {shown.map((item) => {
                const isSel = selected.has(item.url);
                return (
                  <div key={item.url} className={`gallery-card ${isSel ? "selected" : ""}`}>
                    <LazyImage item={item} onOpen={(opener) => openLightbox(item, opener)} />
                    <label className="gallery-check">
                      <input type="checkbox" aria-label={`${tr("Select")}: ${item.prompt || tr("generated image")}`} checked={isSel} onChange={() => toggleSelect(item.url)} style={{ width: 15, height: 15, accentColor: "var(--md-sys-color-primary)" }} />
                    </label>
                    <div className="gallery-caption">
                      {item.prompt || tr("No prompt")}
                    </div>
                    <div className="gallery-meta">
                      <span>{item.model || "—"}</span>
                      {item.seed != null && <span>{tr("seed")} {item.seed}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
            {limit < filtered.length && (
              <div className="gallery-more">
                <span>{tr("Showing {shown} of {total}").replace("{shown}", shown.length).replace("{total}", filtered.length)}</span>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined"
                  onClick={() => setLimit((current) => Math.min(current + PAGE, filtered.length))}
                  style={{ height: 30, fontSize: 12 }}
                >
                  {tr("Load more")}
                </button>
                <div ref={sentinelRef} className="gallery-sentinel" aria-hidden="true" />
              </div>
            )}
          </>
        )}
      </div>

      {lightbox && (
        <div
          ref={lightboxRef}
          className="gallery-lightbox"
          tabIndex={-1}
          onClick={closeLightbox}
          role="dialog"
          aria-modal="true"
          aria-label={tr("Image preview")}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 12, padding: 24, overflowY: "auto", overscrollBehavior: "contain" }}
        >
          {/* Stops clicks inside the preview from closing it (download / text selection). */}
          <div
            onClick={(event) => event.stopPropagation()}
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, maxWidth: "92%", margin: "auto" }}
          >
            <img src={lightbox.url} alt={lightbox.prompt || tr("generated image")} decoding="async" style={{ maxWidth: "100%", maxHeight: "min(78vh, calc(100dvh - 190px))", borderRadius: 10, objectFit: "contain" }} />
            <div style={{ maxWidth: 640, color: "#ccc", fontSize: 13, textAlign: "center" }}>{lightbox.prompt || "—"}</div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "center", fontSize: 12, color: "#999" }}>
              {lightbox.model && <span>{tr("Model")}: {lightbox.model}</span>}
              {lightbox.seed != null && <span>{tr("Seed")}: {lightbox.seed}</span>}
              {lightbox.createdAt && <span>{fmtDate(lightbox.createdAt)}</span>}
              <a className="m3-btn m3-btn-outlined lightbox-btn" href={lightbox.url} download style={{ display: "inline-flex", gap: 5, alignItems: "center", height: 30, fontSize: 12, textDecoration: "none" }}>
                <Download size={13} /> {tr("Download")}
              </a>
              <button ref={lightboxCloseRef} className="m3-btn m3-btn-outlined" onClick={closeLightbox} style={{ display: "inline-flex", gap: 5, alignItems: "center", height: 30, fontSize: 12 }}>
                <X size={13} /> {tr("Close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(Gallery);
