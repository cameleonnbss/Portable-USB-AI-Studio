# Portable AI Studio — Android

The phone app is a thin WebView shell around the studio that runs on your
computer: start the studio on the stick, open the app, enter the address shown in
**Server** (for example `http://192.168.1.20:1420`), and the whole studio — chat,
Code Agent, Studio Agent, Jarvis, video, coach — opens on the phone. The
microphone permission powers voice input and Jarvis spoken replies.

Nothing is sent to a third party: the app only talks to your own machine on your
network.

## Build it

The APK is built by CI (`.github/workflows/android.yml`) on every `v*` tag and on
demand from the Actions tab. Locally:

```bash
cd android
gradle assembleDebug          # or: ./gradlew assembleDebug once a wrapper exists
# APK: app/build/outputs/apk/debug/app-debug.apk
```

Requirements: JDK 17 and Android SDK 34. The release build is signed with the
debug key so it installs straight from the releases page; use your own keystore
before publishing on a store.

## Change the server address

Long-press the dialog's **Change address** button, or clear the app data — the
address is stored in the app's `studio` preferences (`server_url`).

## Full studio on the phone

The web UI now ships a mobile shell (`app/frontend/src/mobile.css`): below 820 px
the sidebar becomes a compact scrollable tab strip, grids stack, and modals fit
the screen. The APK therefore opens every tab — chat, Code Agent, Studio Agent,
video, coach, plugins, settings — adapted to the phone.

The backend still runs on the computer: the studio needs Node, Python/PyTorch and
the model weights. For a fully on-device backend, run the studio inside Termux
(`pkg install nodejs python ffmpeg`, then `node scripts/exe/entry.cjs serve`) and
point the app at `http://127.0.0.1:1420`; the Python video worker needs a Termux
PyTorch build.

## Why the APK is small

The APK is ~3 MB because it contains the **phone screen**, not the engine. The
studio's engine is Node + Python/PyTorch + model weights; a 30 GB model and a
CUDA build cannot ship inside an APK. The app therefore needs the studio running
on a computer on the same Wi-Fi (or on the phone through Termux), and pairs with
it using the six-digit code from Studio Agent → Cluster → Link a device.

A fully embedded engine would mean bundling a Node runtime (nodejs-mobile) plus
llama.cpp for arm64 and a PyTorch build, and still downloading the weights on the
phone. That is a separate, much larger project; the current APK is the client for
the engine you already run.
