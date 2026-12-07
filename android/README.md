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
