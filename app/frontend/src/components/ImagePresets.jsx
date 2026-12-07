/*
 * Uncensored AI Studio — portable local AI studio
 * Copyright (c) 2026 camzzz
 * Licensed under the MIT License — see the LICENSE file for details.
 */

import React, { memo } from "react";
import { Wand2 } from "lucide-react";
import { IMAGE_PRESETS } from "../data/imagePresets";

function ImagePresets({ onApply, disabled = false }) {
  return (
    <div style={{ marginTop: "10px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.74rem", color: "var(--md-sys-color-outline)", marginBottom: "6px" }}>
        <Wand2 size={13} />
        <span>Style presets — adds style words and settings, keeps your prompt</span>
      </div>
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
        {IMAGE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="m3-btn m3-btn-secondary"
            style={{ height: "28px", fontSize: "0.74rem", padding: "0 10px" }}
            onClick={() => onApply(preset)}
            disabled={disabled}
            title={`${preset.prompt}\nSize ${preset.width}×${preset.height} · ${preset.steps} steps · CFG ${preset.cfgScale}`}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default memo(ImagePresets);
