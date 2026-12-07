#!/usr/bin/env python3
"""
Uncensored AI Studio — portable local AI studio
Copyright (c) 2026 camzzz
Licensed under the MIT License — see the LICENSE file for details.

diffusers_worker.py — real local text-to-video through the diffusers library.

The server never imports torch itself: it spawns this worker, which loads one of
the open-weights video pipelines (Wan 2.1/2.2, LTX-Video, CogVideoX,
HunyuanVideo, Mochi, Stable Video Diffusion, AnimateDiff), renders the frames,
writes a PNG sequence and, when it can, an MP4. Everything is reported as JSON
lines on stdout so the studio can show progress.

Usage:
    python diffusers_worker.py '{"mode":"check"}'
    python diffusers_worker.py '{"mode":"generate","repo":"...","prompt":"...", ...}'

Nothing is downloaded here unless the weights are missing: `from_pretrained`
pulls them from the Hugging Face cache, which is exactly what the studio's
model download button pre-fills.
"""

import inspect
import json
import os
import sys
import time
import traceback


def emit(payload):
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


PIPELINE_CLASSES = [
    "WanPipeline",
    "WanImageToVideoPipeline",
    "LTXPipeline",
    "LTXImageToVideoPipeline",
    "CogVideoXPipeline",
    "CogVideoXImageToVideoPipeline",
    "HunyuanVideoPipeline",
    "MochiPipeline",
    "StableVideoDiffusionPipeline",
    "AnimateDiffPipeline",
]


def load_args():
    raw = ""
    if len(sys.argv) > 1:
        raw = sys.argv[1]
    elif not sys.stdin.isatty():
        raw = sys.stdin.read()
    if not raw.strip():
        return {"mode": "check"}
    return json.loads(raw)


def check():
    info = {
        "mode": "check",
        "ok": False,
        "python": sys.version.split()[0],
        "torch": None,
        "diffusers": None,
        "device": "cpu",
        "cuda": False,
        "mps": False,
        "gpu": "",
        "vramGb": 0,
        "pipelines": {},
        "missing": [],
    }
    try:
        import torch  # noqa: F401

        info["torch"] = torch.__version__
        info["cuda"] = bool(torch.cuda.is_available())
        if torch.cuda.is_available():
            info["device"] = "cuda"
            info["gpu"] = torch.cuda.get_device_name(0)
            props = torch.cuda.get_device_properties(0)
            info["vramGb"] = round(props.total_memory / (1024 ** 3), 1)
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            info["device"] = "mps"
            info["mps"] = True
            info["gpu"] = "Apple Silicon (MPS)"
    except Exception as exc:  # pragma: no cover - depends on the machine
        info["missing"].append("torch")
        info["torchError"] = str(exc)

    try:
        import diffusers

        info["diffusers"] = getattr(diffusers, "__version__", "unknown")
        for name in PIPELINE_CLASSES:
            info["pipelines"][name] = hasattr(diffusers, name)
    except Exception as exc:  # pragma: no cover - depends on the machine
        info["missing"].append("diffusers")
        info["diffusersError"] = str(exc)

    info["ok"] = bool(info["torch"] and info["diffusers"])
    emit(info)
    return 0


def pick_pipeline_class(diffusers, plan):
    wanted = plan.get("pipeline") or ""
    names = [wanted] + PIPELINE_CLASSES
    for name in names:
        if not name:
            continue
        cls = getattr(diffusers, name, None)
        if cls is not None:
            return name, cls
    raise RuntimeError(
        "This diffusers version has no video pipeline. Upgrade with: pip install -U diffusers"
    )


def build_kwargs(pipe, plan, prompt, negative, seed):
    import torch

    wanted = {
        "prompt": prompt,
        "negative_prompt": negative or None,
        "height": int(plan.get("height") or 480),
        "width": int(plan.get("width") or 832),
        "num_frames": int(plan.get("frames") or 49),
        "num_inference_steps": int(plan.get("steps") or 30),
        "guidance_scale": float(plan.get("guidance") or 5.0),
        "generator": torch.Generator(device="cpu").manual_seed(int(seed)),
    }
    try:
        accepted = inspect.signature(pipe.__call__).parameters
    except (TypeError, ValueError):  # pragma: no cover - exotic pipelines
        accepted = {}
    kwargs = {key: value for key, value in wanted.items() if key in accepted and value is not None}
    # Some pipelines call it `negative_prompt` and reject None, others accept it.
    if "negative_prompt" not in kwargs and negative:
        kwargs["negative_prompt"] = negative
    return kwargs


def generate(plan):
    started = time.time()
    out_dir = plan.get("outDir") or os.getcwd()
    frames_dir = os.path.join(out_dir, "frames")
    os.makedirs(frames_dir, exist_ok=True)

    emit({"stage": "import", "progress": 2, "message": "Importing torch and diffusers…"})
    import torch
    import diffusers

    name, cls = pick_pipeline_class(diffusers, plan)
    repo = plan.get("repo")
    if not repo:
        raise RuntimeError("No model repository was provided.")

    device = "cuda" if torch.cuda.is_available() else ("mps" if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available() else "cpu")
    dtype = torch.float16 if device in ("cuda", "mps") else torch.float32

    emit({"stage": "load", "progress": 5, "message": f"Loading {repo} ({name}) on {device}…"})
    load_kwargs = {"torch_dtype": dtype}
    if plan.get("baseModel"):
        load_kwargs["base"] = plan["baseModel"]

    try:
        pipe = cls.from_pretrained(repo, **load_kwargs)
    except TypeError:
        load_kwargs.pop("base", None)
        pipe = cls.from_pretrained(repo, **load_kwargs)

    if plan.get("motionAdapter"):
        try:
            adapter_cls = getattr(diffusers, "MotionAdapter", None)
            if adapter_cls is not None:
                pipe.motion_adapter = adapter_cls.from_pretrained(plan["motionAdapter"])
        except Exception as exc:
            emit({"stage": "warn", "progress": 8, "message": f"Motion adapter not loaded: {exc}"})

    pipe = pipe.to(device)
    for method, label in (
        ("enable_model_cpu_offload", "CPU offload"),
        ("enable_vae_slicing", "VAE slicing"),
        ("enable_vae_tiling", "VAE tiling"),
    ):
        if plan.get("lowVram") and hasattr(pipe, method):
            try:
                if method == "enable_model_cpu_offload" and device != "cuda":
                    continue
                getattr(pipe, method)()
                emit({"stage": "setup", "progress": 9, "message": f"Enabled {label}."})
            except Exception:
                pass

    prompt = plan.get("prompt") or ""
    negative = plan.get("negativePrompt") or ""
    seed = int(plan.get("seed") or 42)

    if plan.get("image") and os.path.exists(plan["image"]):
        from PIL import Image

        image = Image.open(plan["image"]).convert("RGB")
        plan["image"] = image

    kwargs = build_kwargs(pipe, plan, prompt, negative, seed)
    if plan.get("image") and "image" in inspect.signature(pipe.__call__).parameters:
        kwargs["image"] = plan["image"]

    total_steps = int(kwargs.get("num_inference_steps") or 30)

    def on_step_end(pipe_arg, step, timestep, callback_kwargs):
        pct = 10 + int((step + 1) / max(1, total_steps) * 72)
        emit({"stage": "render", "progress": min(82, pct), "step": step + 1, "steps": total_steps})
        return callback_kwargs

    if "callback_on_step_end" in inspect.signature(pipe.__call__).parameters:
        kwargs["callback_on_step_end"] = on_step_end

    emit({"stage": "render", "progress": 10, "message": "Rendering frames…"})
    result = pipe(**kwargs)
    frames = getattr(result, "frames", None) or getattr(result, "images", None)
    if not frames:
        raise RuntimeError("The pipeline returned no frames.")
    frames = frames[0] if isinstance(frames[0], list) else frames

    emit({"stage": "save", "progress": 84, "message": f"Saving {len(frames)} frames…"})
    from PIL import Image as PILImage

    for index, frame in enumerate(frames):
        path = os.path.join(frames_dir, f"frame_{index:06d}.png")
        frame.save(path)

    video_path = os.path.join(out_dir, "render.mp4")
    try:
        from diffusers.utils import export_to_video

        export_to_video(frames, video_path, fps=int(plan.get("fps") or 16))
        emit({"stage": "video", "progress": 95, "message": "MP4 written by diffusers."})
    except Exception as exc:
        video_path = ""
        emit({"stage": "warn", "progress": 92, "message": f"MP4 export skipped ({exc}); the studio will encode the frames."})

    emit(
        {
            "stage": "done",
            "progress": 100,
            "framesDir": frames_dir,
            "frameCount": len(frames),
            "video": video_path,
            "pipeline": name,
            "device": device,
            "elapsedSeconds": round(time.time() - started, 1),
        }
    )
    return 0


def main():
    try:
        plan = load_args()
    except Exception as exc:
        emit({"stage": "error", "error": f"Invalid JSON arguments: {exc}"})
        return 2

    mode = plan.get("mode") or "generate"
    try:
        if mode == "check":
            return check()
        return generate(plan)
    except Exception as exc:  # pragma: no cover - depends on the model
        emit(
            {
                "stage": "error",
                "error": str(exc),
                "traceback": traceback.format_exc()[-4000:],
            }
        )
        return 1


if __name__ == "__main__":
    sys.exit(main())
