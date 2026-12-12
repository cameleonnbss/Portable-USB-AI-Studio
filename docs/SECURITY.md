# Security

## Supported versions

Security fixes ship on the latest release (currently 1.46.x). There is no LTS
branch.

## The model

- The studio is a local web app. By default it binds `127.0.0.1`, so only the
  computer that runs it can open it.
- It has no user accounts. The only authentication is the opt-in phone access
  code.
- Data stays in `app/`: chats, outputs, `app/config/*.json` (API keys, Telegram
  token, network secret) and models. Nothing is sent to a third party except a
  download you start, a web search you turn on, a cloud provider you configure,
  and an update you press.
- Fonts are bundled. The UI makes no request to Google Fonts.

## Phone and tablet access

- Off by default. Enabling it in **Settings → Phone & Network Access** binds the
  server to `0.0.0.0`.
- A remote device sees a lock page and must enter the 6-digit code. The code is
  shown only on the host (loopback).
- Sessions are HMAC-signed, `HttpOnly`, `SameSite=Lax` cookies valid for 30
  days. Eight wrong codes from one address in five minutes are refused. **New
  code** rotates the signing secret and signs out every device.
- A remote session can use chat, image/video generation, speech and history. It
  cannot open a terminal; run agents, plugins or the desktop; export a backup;
  install an update; change network or server settings; read the code; migrate
  the drive; or use the USB/product tools.
- The LAN page is HTTP, not HTTPS. A device on the same Wi-Fi can observe the
  traffic. Use phone access only on a trusted network, never on public Wi-Fi.
- Anyone with the code and network access gets the remote permissions above for
  30 days. Rotate the code when a device is lost.

## Origin and request checks

- Requests from another website are refused. The server checks the `Origin`
  header, `Sec-Fetch-Site`, and the request host.
- CORS wildcards are gone. An `Origin` must match the request host or an entry
  in `STUDIO_ALLOWED_ORIGINS` (comma-separated, for a reverse proxy).
  `Origin: null` is accepted for sandboxed previews; it cannot carry cookies
  for another site.
- State-changing requests use `application/json`, except the form-encoded
  login. This blocks classic HTML form CSRF.

## Static files

- Paths are resolved under `app/dist` and rejected if they escape (`..`,
  encoded separators, NUL). `/api`, `app/config`, `shots` and the rest of the
  drive are not served.
- Config writes use mode `0600` where the filesystem supports it. FAT/exFAT
  ignores file modes.

## Known limits

- A local process or another user on the same computer can read the files and
  call loopback endpoints. This is not a sandbox.
- The code has six digits. Rate limiting makes guessing impractical, not
  impossible. Turn phone access off when you do not need it.
- The studio runs third-party binaries and coding agents with the permissions
  of your user account. Treat every agent as code you chose to run.

## Reporting

Open a private security advisory on GitHub (Security → Advisories) instead of a
public issue. Include the version, the operating system, and the steps to
reproduce. Do not include real API keys.
