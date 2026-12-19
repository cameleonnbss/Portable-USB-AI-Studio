# Changelog

All notable changes to **Uncensored AI Studio** are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
the project uses [Semantic Versioning](https://semver.org/).

## [2.0.3] — 2026-12-19

### Valid image size fields, translated chat actions and model search

- **Image Width and Height stay valid.** Clearing the field or typing a value
  below 64 or above 2048 no longer turns the size into `NaN`: the value snaps
  to a multiple of 64 between 64 and 2048, and an empty field keeps the last
  valid size.
- **Chat tooltips and message actions follow the language.** The conversation
  settings tooltip, Edit and Regenerate buttons, Copy failure alert, Stop
  answer tooltip, voice controls, Save current and Send message are translated
  in all nine languages.
- **Model Manager discovery controls follow the language.** The Hugging Face
  search field and its clear button, the Vision and Uncensored filters, Clear
  filters, loading and fallback notices, Qwen quantization selector, URL
  download field, Stop Download and the download buttons are translated in
  all nine languages.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **326 script files
  and 12 JSON files**. **913 tests pass** (5 more than 2.0.2: new
  `ui-203.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: Width and Height keep a finite multiple
  of 64 after clearing, 0, 96 and 9999; chat tooltips and action labels are
  French; Model Manager search, filters, clear button and Qwen select are
  French; axe-core reports 0 violation on the Image settings, Chat and Model
  Manager screens; 0 page error. The 1.95–2.02 WebKit checks all pass again on
  the 2.0.3 build.

## [2.0.2] — 2026-12-19

### Labelled settings, translated install banner and gallery, lightbox fix

- **More Settings controls have accessible names.** In Settings → Text,
  **System Prompt**, **Seed**, **Context Size**, **Temperature**, **Max Response
  Tokens**, **CPU Threads**, **GPU Layers** and **Batch Size** are linked to
  their labels; the Speech and TTS sections now label **Default Backend**,
  **Default Language**, **CPU Threads**, **Default Voice** and **Speed**.
  axe-core reports 0 violation with the Text, Speech and TTS sections expanded.
- **Install banner follows the language.** **Install this app**, its
  description, **Install**, **Opening…** and **Not now** are translated in all
  nine languages, and the banner updates when the language changes.
- **The gallery is fully translated.** Search, model filter, selection
  checkboxes, captions, **No preview**, **Showing {shown} of {total}**,
  **Load more**, delete alerts, error messages, lightbox metadata and buttons
  follow the chosen language in all nine languages; gallery dates use the
  selected locale. Every image card now has a named selection checkbox, and
  the lightbox **Close** button uses the light-on-dark button style so it is
  readable on the dark overlay.
- **More chat labels follow the language.** The model loading label uses the
  translated **Loading…** phrase, the stop button tooltip uses **Stop
  generation**, and the instruction name field uses **Name this instruction**.
  Missing translations for **Retry**, **Close**, **Model**, **Install**,
  **Stop generation** and **unknown** are filled in for every language.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **324 script files
  and 12 JSON files**. **908 tests pass** (6 more than 2.0.1: new
  `ui-202.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: the expanded Text, Speech and TTS
  settings have labelled controls and 0 axe-core violation; the synthetic
  install banner shows French text and dismisses; the gallery shows French
  labels, captions, selection names, lightbox buttons and a light Close button,
  then switches to Spanish; 0 page error. The 1.95–2.01 WebKit checks all pass
  again on the 2.0.2 build.

## [2.0.1] — 2026-12-19

### Reliable model delete test, keyboard switches and translated model picker

- **Model delete test is reliable on any runner.** `model-library-delete.test.cjs`
  no longer compares the runner's free-space delta (which other processes can
  change) against a 95 % threshold. It still checks the exact deleted size,
  `reclaimedBytes === BODY.length`, the removal of the model, its SHA-256
  sidecar and any `.part` file, and now validates that `diskBefore` and
  `diskAfter` report numeric `freeBytes` / `totalBytes` (or `null` when the
  platform cannot report them).
- **Settings switches are keyboard accessible.** The toggles in the
  image-generation and speech sections are real `<button role="switch">`
  elements instead of a clickable `<label>` with `role="checkbox"`; they take
  keyboard focus, flip with `Space` or `Enter`, expose `aria-checked`, and keep
  their existing look. The image width, height and random seed fields now have
  associated labels and the detail steps slider has an accessible name, so
  axe-core reports 0 violation on the expanded image settings.
- **Model picker labels follow the language.** **No model loaded (Select GGUF)**,
  **Use local**, **Loading…**, **Not loaded** and **Ready** are translated in all
  nine languages (French, Spanish, German, Italian, Portuguese, Arabic, Chinese,
  Japanese and English fallback).
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **323 script files
  and 12 JSON files**. **902 tests pass** (4 more than 2.0.0: new
  `ui-201.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: the image settings toggles are
  `button[role="switch"]` with `aria-checked`, take focus, flip with `Space` or
  `Enter`, and axe-core reports 0 violation on the expanded image settings; the
  chat model picker shows **Aucun modèle chargé (choisir un GGUF)** in the
  trigger and the menu, and the status badge shows **Non chargé**; 0 page error.
  The 1.95–2.00 WebKit checks all pass again on the 2.0.1 build, and
  `model-library-delete.test.cjs` passed 3 times in a row.

## [2.0.0] — 2026-12-19

### Reduce animations setting, accessible slider and translated chat header

- **Reduce animations setting.** Settings → Appearance has a new **Motion**
  section with a real checkbox **Reduce animations**. It sets
  `data-reduce-motion="true"` on the page, collapses transitions, spinners and
  smooth scrolling across the studio, and is saved in `localStorage`
  (`studio.reduceMotion`) and `app/config/ui-settings.json`; it survives a
  reload and a copied studio. The server accepts only a boolean and drops other
  values. All nine languages translate the label and description.
- **Font size slider has a name.** The range input in Settings → Appearance now
  has an `aria-label` from the translated **Font Size** label; axe-core reports
  0 violation on the appearance screen.
- **Cancelling a conversation delete returns focus.** After **Cancel** in the
  delete confirmation, focus goes back to the row’s `…` actions button instead
  of the page body; confirming still moves focus to the next row or the search
  field.
- **Remaining chat header labels follow the language.** **Open conversations**,
  **Conversations**, **Start New Chat**, **Select GGUF Model**, **Switch back to
  a local model**, **Saved instructions**, **Instruction name** and **The model
  is still writing** use translated phrases in all nine languages.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **322 script files
  and 12 JSON files**. **898 tests pass** (7 more than 1.99.0: new
  `ui-200.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: the Reduce animations checkbox started
  unchecked with `data-reduce-motion="false"`; ticking it set the attribute and
  `studio.reduceMotion` to true, collapsed transitions to 0.000001s, saved
  `reduceMotion: true` in `app/config/ui-settings.json`, and axe-core reported
  **0 violation**; a reload restored the checked box and the attribute;
  unticking it restored normal motion and saved `reduceMotion: false`; the chat
  header read « Ouvrir les conversations », « Nouvelle conversation » and
  « Choisir un modèle GGUF »; cancelling a conversation delete returned focus to
  the row’s `…` button with both rows still present; confirming still focused
  the next row, then the search field; 0 page error. The 1.95.0 to 1.99.0
  WebKit checks still pass. Captures: `200-phone-settings-motion.png`,
  `200-phone-conversation-cancel.png`.

## [1.99.0] — 2026-12-19

### Translated activity centre, visible toasts and conversation delete focus

- **The activity centre follows the chosen language.** The top-bar button label
  and tooltip (**Activity**, **1 job running**, **N jobs running**), the popover
  title, the Close label, the empty text, the **Running** and **Finished**
  sections, job kinds (**Download**, **Video**, **Install**, **Copy**, **Job**),
  statuses (**Running**, **Waiting**, **Finished**, **Failed**, **Stopped**), row
  titles (**Open …**) and the toast **View** / **Dismiss** labels now use
  translated phrases in all nine languages. The server still sends its English
  `kindLabel`; the client translates by job kind.
- **Activity toasts stay clickable on phones.** Toasts render in a body portal,
  so their layer sits above the Jarvis floating button. Before, at 390×844, the
  Jarvis button covered the toast **Dismiss** button.
- **Deleting a conversation keeps focus in the panel.** After a confirmed
  delete, focus moves to the next (or previous) conversation row, or to the
  search field when the list is empty. Cancelling leaves focus unchanged.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **321 script files
  and 12 JSON files**. **891 tests pass** (4 more than 1.98.0: new
  `ui-199.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: with one running download and one finished
  video, the activity button read « 1 tâche en cours », the popover showed
  « Activité », « Fermer l’activité », « En cours (1) », « Terminé »,
  « Téléchargement », « Vidéo », « 42% » and « Ouvrir … »; axe-core reports
  **0 violation**; Escape returned focus to the activity button; a newly
  finished install raised a toast « Installation · Terminé » with « Voir » and
  « Fermer », and Dismiss closed it; deleting the first of two conversations
  focused « Conversation B », deleting the last focused the search field;
  axe-core reports **0 violation** on the empty panel; switching to Spanish
  showed « 1 tarea en curso », « Actividad », « Cerrar actividad »,
  « En curso (1) », « Terminado », « Descarga » and « Vídeo »; 0 page error.
  The 1.95.0, 1.96.0, 1.97.0 and 1.98.0 WebKit checks still pass. Captures:
  `199-phone-activity-fr.png`, `199-phone-activity-toast.png`,
  `199-phone-conversations-empty.png`.

## [1.98.0] — 2026-12-18

### Chat draft memory, translated alerts and named top bar controls

- **The unsent Chat draft survives reloads.** The composer saves its text in
  `localStorage` under `studio.chat.draft`, including line breaks. A reload
  restores the text and enables Send and the Clear chip. Editing an old
  message does not overwrite the saved draft; cancelling the edit clears the
  composer and the saved draft, like Clear, Escape and sending. Missing or
  blocked storage gives an empty composer.
- **The remaining app alerts follow the chosen language.** **Could not save
  this choice**, **Diagnostics Failed**, **Clean Safe Files?**, **Cleanup
  Failed** and the cleanup dialog now use translated titles, labels and
  message. The cleanup message lists the item count and the freed space; all
  phrases exist in the nine languages.
- **Top bar controls declare their role and name.** The light/dark switch has
  an explicit `aria-label` equal to its tooltip (French in the French UI), and
  the sidebar toggle, command palette button, theme switch and theme menu
  trigger are `type="button"`.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **320 script files
  and 12 JSON files**. **887 tests pass** (6 more than 1.97.0: new
  `ui-198.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: the fresh composer had no draft; a
  multiline draft was saved raw; editing an old message kept the saved draft;
  cancelling the edit cleared both; a reload restored the exact multiline
  draft with Send and the French Clear chip ready; axe-core reports
  **0 violation** on the restored draft; Clear removed the draft and the next
  reload stayed empty; the theme switch had a French accessible name equal to
  its tooltip, flipped light→dark and updated its name; all top bar controls
  had `type="button"`; 0 page error. The 1.95.0, 1.96.0 and 1.97.0 WebKit
  checks still pass. Capture: `198-phone-draft-restored.png`.

## [1.97.0] — 2026-12-18

### Sidebar history keeps its state, focus and language

- **Open history sections stay open across reloads.** The three sidebar
  sections (**Chat**, **Speech**, **TTS**) are saved in `localStorage` under
  `studio.sidebar.chatHistory`, `studio.sidebar.speechHistory` and
  `studio.sidebar.ttsHistory`. A fresh profile still starts collapsed; invalid
  values or blocked storage fall back to closed.
- **Focus stays in the history list after a delete.** After a confirmed delete,
  focus moves to the next (or previous) row's **Open** button, and to the
  section arrow when the list becomes empty. Cancelling returns focus to the
  same **Delete** button. The dialog focus return and phone drawer stay intact.
- **Delete confirmations follow the chosen language.** Chat conversation,
  **Delete all**, speech transcription and TTS output dialogs now use
  translated titles, messages, confirm buttons and failure alerts in the nine
  languages; the fallback row and error names are translated too.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **318 script files
  and 12 JSON files**. **881 tests pass** (5 more than 1.96.0: new
  `history-197.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: all three history sections opened, their
  three `localStorage` keys became `true`, all three stayed open after reload;
  the Chat delete dialog showed the French title, message and buttons; Cancel
  returned focus to the same **Delete** button; confirming the first of two
  chats moved focus to the remaining chat's **Open** button and kept the
  drawer open; deleting the last chat moved focus to the Chat history arrow,
  showed the translated empty note and kept the drawer open; axe-core reports
  **0 violation** after each delete, with 0 page error. At 1280×800 a saved
  open section started expanded (axe 0, 0 page error). The 1.95.0 and 1.96.0
  WebKit checks still pass. Captures: `197-phone-history-persist.png` and
  `197-phone-history-focus.png`.

## [1.96.0] — 2026-12-18

### Phone drawer, Coach tab memory and composer label

- **Expanded histories are usable in the phone drawer.** The phone stylesheet
  no longer hides `.sidebar-history-list`; the three history lists stay
  visible when expanded, with a 168 px scroll window and 44 px touch controls
  for Open and Delete. A saved chat shows its title and named delete button,
  and opening it closes the drawer.
- **The phone drawer works from the keyboard.** The closed sidebar is inert and
  `aria-hidden`; opening the drawer moves focus to its **Close** button, keeps
  `Tab` / `Shift+Tab` inside, closes on `Escape` without clearing the Chat
  draft, and returns focus to the menu button. Choosing a screen, the Close
  button and the scrim do the same. The **First steps** card is hidden while
  the drawer is open and returns when it closes. On desktop a collapsed
  sidebar is also inert, and an open one is unchanged.
- **Coach remembers its active tab.** The last **Plan**, **Skills** or
  **Tools** tab is saved in `localStorage` under `studio.coach.panel` and
  restored after a reload; unknown values or a blocked storage fall back to
  **Plan**.
- **The composer Clear chip keeps its visible words in its name.** The
  accessible name now starts with the visible label (`Clear Esc — Clear the
  field`, French equivalents), fixing a French
  `label-content-name-mismatch` axe rule on a non-empty draft.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **316 script files
  and 12 JSON files**. **876 tests pass** (6 more than 1.95.0: new
  `phone-nav-196.test.cjs`). Frontend build passes.
- **Real WebKit check.** At 390×844: the closed drawer is inert, opening
  focuses **Close**, `Tab` / `Shift+Tab` stay inside, Escape, Close, the scrim
  and a screen choice return focus to the menu button, Escape keeps the Chat
  draft, all three history lists are visible with 44 px controls, axe-core
  reports **0 violation** on the drawer with histories open and First steps
  hidden, with no horizontal overflow and 0 page error. At 1280×800: Coach
  restores **Tools** after a reload (axe 0) and the collapsed sidebar is
  inert. The 1.95.0 WebKit checks still pass. Capture:
  `196-phone-drawer-history.png`.

## [1.95.0] — 2026-12-18

### Accessibility audit: zero axe-core violations on every screen

- **Audit of all 18 screens and overlays with axe-core (WCAG 2.0/2.1 A/AA).**
  The baseline run at 1280×800 and 390×844 found 7 rule types: sidebar
  `nested-interactive` (3 per screen: Chat, Speech and TTS rows held their
  history toggle inside the row; history rows held Delete inside Open),
  `label-content-name-mismatch` on Chat (4: Export Markdown and the three
  model download buttons), `aria-required-children` and `select-name` on
  Coach, `button-name` on Agents IA (5 chevron buttons), `color-contrast` on
  Terminal (5 First steps lines at 4.34:1) and
  `scrollable-region-focusable` on Agent code at 390 px. Final run:
  **0 violation** on all 18 screens at both sizes, on the Skills and Tools
  panels, with all three histories expanded, on the fresh Chat start screen,
  with Agent details open, and on the first-launch, conversations, shortcuts
  and Jarvis overlays. No horizontal overflow and 0 page error at both sizes.
- **Fixes.** Sidebar rows with history now hold two sibling buttons (Select
  and history toggle with `aria-expanded` / `aria-controls`); history items
  hold Open and a named Delete button. Coach tabs are a real
  `tablist` / `tab` / `tabpanel` set with `aria-selected`, `aria-controls`,
  `aria-labelledby`, roving `tabIndex` and `←` / `→` / `Home` / `End`
  navigation (`utils/tabKeys.mjs`); the Focus, Memory kind and MCP selects are
  named. Agents IA chevrons name the agent, expose `aria-expanded` /
  `aria-controls` and keep their details mounted with `hidden`. Chat Export
  and download buttons keep their visible words in their accessible name.
  The First steps card is an opaque `<aside>` (no `role="dialog"`), and the
  Code Agent transcript is a labelled, focusable region.
- **Keyboard checks in WebKit.** The Coach tabs move focus and selection with
  `→`, `←` (with wrap), `Home` and `End`; one `Tab` stop reaches the active
  panel. In the sidebar, `Tab` moves from the Chat button to its history
  toggle and `Enter` opens and closes the list; the three history lists
  resolve their `aria-controls` targets and a saved conversation shows Open
  and Delete as separate buttons. The Agents IA chevron opens its details and
  updates its label and `aria-expanded`. The mobile drawer opens inside
  390 px, closes after choosing a screen and keeps 0 page error.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **314 script files
  and 12 JSON files**. **870 tests pass** (6 more than 1.94.0: new
  `a11y-195.test.cjs`). Frontend build passes.
- **Captures.** `195-sidebar-desktop.png`, `195-sidebar-mobile.png`,
  `195-coach-tabs.png`, `195-coach-card-{plan,skills}-{desktop,mobile}.png`,
  `195-agents-details.png` and `195-chat-start.png`.

## [1.94.0] — 2026-12-17

### Keyboard access for the remaining dialogs

- **Eight remaining dialogs work from the keyboard.** The getting-started
  guide, gallery lightbox, Jarvis, guided models picker, setup wizard,
  first-launch check, activity centre and coach profile sheet now take focus
  when they open, keep `Tab` and `Shift+Tab` inside, close with `Escape` and
  return focus to the button, thumbnail, nav entry or field that opened them.
  The activity centre closes from `Escape`, its close button or a row and
  returns focus to the Activity button; the lightbox also returns focus after
  a backdrop click and after its **Close** button. Dialogs expose
  their visible title and description through `aria-labelledby` /
  `aria-describedby`; Jarvis's FAB carries `aria-haspopup`, `aria-expanded`
  and `aria-controls`; the setup wizard moves focus to the new step title on
  every step change. The shared focus trap now sends `Tab` / `Shift+Tab` to
  the first / last control when focus starts on a heading with `tabIndex=-1`.
  Chat `Escape`, stop-generation `Escape` and `Ctrl/Cmd+Shift+K` ignore open
  dialogs, so closing Jarvis or the activity centre no longer clears the draft
  or opens the palette. The lightbox image is capped at
  `min(78vh, calc(100dvh - 190px))` and its overlay scrolls on short landscape
  screens, keeping **Download** and **Close** visible at 844×390.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **312 script files
  and 12 JSON files**. **864 tests pass** (10 more than 1.93.0: new
  `dialog-keys-194.test.cjs`). Frontend build passes.
- **Real WebKit keyboard and multi-size check.** Real WebKit (Safari 18.2
  engine) at 1280×800: **62/62 keyboard checks pass** — initial focus, full
  `Tab` / `Shift+Tab` cycles, `Escape`, return focus after keyboard and mouse
  opening, backdrop click on the lightbox and the setup wizard, and step-title
  focus on wizard changes — with **0 page error**; closing Jarvis leaves the
  chat draft intact. The eight dialogs were also measured at **320×568**,
  **390×844**, **768×1024**, **1024×768**, **844×390** landscape and
  **1280×800** desktop: every dialog fits the viewport, **0 interactive
  control outside the screen**, `document.scrollWidth === innerWidth`, and the
  lightbox keeps its 600×600 image with both controls visible and returns
  focus to the thumbnail at all six sizes. Captures (48 files):
  `194-{slug}-{first-launch,guide,jarvis,activity,guided-models,lightbox,setup,coach}.png`
  for the six sizes.

## [1.93.0] — 2026-12-17

### Screen-by-screen contrast audit and keyboard access for the remaining dialogs

- **Every screen keeps 4.5:1 contrast in all 13 themes.** Real WebKit audit of
  the 18 sidebar screens (top and scrolled content) in Light Default and Dark
  Default, then all 13 themes, found and fixed: generator placeholder
  (opacity 0.8, **4.48:1** → **7.44:1**); coach warning chips (**2.99:1** /
  **3.56:1** light, **2.48:1** / **3.55:1** dark) and hero copy; control center
  auto-reason (**3.58:1**), risk badges (**4.30:1** low, **4.31:1** high),
  disabled suggestions (**2.49:1** light, **3.54:1** dark), hero paragraph
  (**3.81:1** Sakura) and off chips (**4.26:1**); model type tabs
  (**3.38:1** → lowest gradient stop **5.25:1** across all 13 themes); server
  log colours on `#111` (terminal **2.01:1** → **10.22:1**, LLM **10.07:1**,
  info **15.25:1**, timestamp **7.44:1**); install status badge (**4.08:1**
  light, **3.53:1** dark); agents warning banner (**3.81:1** light,
  **4.02:1** dark); settings value badge (**3.97:1**) and descriptions
  (**4.06:1** Sakura / **4.30:1** Nord); bare `.m3-btn` buttons in dark themes
  (**1.82:1** → readable surface and text). Final audit: **0 text contrast
  defect under 4.5:1** on all 18 screens in all 13 themes; scrolled content and
  the statistics, import preview, palette, guide and shortcuts overlays also
  measure 0 in Light Default and Dark Default.
- **Statistics popover, import preview and command palette work from the
  keyboard.** The statistics popover takes focus when it opens, keeps `Tab`
  and `Shift+Tab` inside, closes on `Escape` and returns focus to **Stats**;
  it is linked to its title with `aria-labelledby` and to its button with
  `aria-controls`. The import preview now uses `aria-labelledby` for its
  visible title (**Aperçu avant import** or **Import impossible**) and
  `aria-describedby` for the file, summary or error message instead of a fixed
  label. The command palette traps `Tab` in its search field, returns focus to
  the button or field that opened it, exposes the search field as a combobox
  (`aria-controls`, `aria-activedescendant`) over a listbox, removes the
  options from the tab order (`tabIndex=-1`), and shows the real
  **Ctrl/Cmd+Shift+K** shortcut in its footer. The shared focus trap now
  ignores controls with `tabIndex=-1`. Real WebKit at 1024×768 and 390×844:
  focus starts in each dialog, `Tab`/`Shift+Tab` stay inside, `Escape` returns
  focus to **Stats**, **Import (.md)** or the palette opener, `↑`/`↓` moves the
  active option, `Enter` runs it and returns focus, and the import error state
  announces **Import impossible** with its reason.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **311 script files
  and 12 JSON files**. **854 tests pass** (10 more than 1.92.0: 6 in new
  `screen-contrast-193.test.cjs` and 4 in new `dialog-keys-193.test.cjs`).
  Frontend build passes.
- **Real WebKit multi-size check and captures.** Real WebKit (Safari 18.2
  engine) runs at **320×568**, **360×640**, **375×667**, **390×844**,
  **744×1133**, **768×1024**, **820×1180**, **834×1112**, **912×1368**,
  **1024×768**, **844×390** landscape and **1280×800** desktop: **0
  page/console error**, `document.scrollWidth === innerWidth`, **0 clipped
  top-bar button** and the version reads **Studio 1.93.0** at every size;
  main view, drawer and theme menu have **0 contrast issue**. The drawer keeps
  `scrollWidth === clientWidth` and **0 button under 40 px**; the theme menu
  fits the viewport at 320×568, 390×844, 768×1024, 834×1112, 1024×768 and
  844×390. Captures (51 files): `193-{slug}-main.png` for the 12 sizes;
  `-drawer.png` at 320×568, 390×844, 744×1133, 768×1024, 820×1180, 834×1112,
  1024×768 and 844×390; `-theme-menu.png` at 320×568, 390×844, 768×1024,
  834×1112, 1024×768 and 844×390 plus `193-ipad-1024x768-theme-menu-dark.png`;
  `193-screen-00…17-*.png` for the 18 screens; and
  `193-{1024x768,iphone-390x844}-{stats,palette,import-preview}.png`.
- **GitHub issues:** no open issue was waiting for an answer during this
  release.

## [1.92.0] — 2026-12-17

### Readable light themes, keyboard-ready comparison dialogs and small-screen dialog fixes

- **Light themes keep 4.5:1 contrast.** The light outline token is now
  `#526074` (**5.65:1** on `#eff1f4`, **5.95:1** on `#f4f7fa`, **6.39:1** on
  white) and every placeholder uses `--md-sys-color-on-surface-variant`
  (`#475569`, **6.70:1** / **7.05:1**) at opacity 1, including the composer,
  drawer search, export instruction and comparison placeholder. The active
  sidebar pill in non-dark themes uses a gradient from `primary` to a 74%
  black mix so its label stays readable, with a soft lavender/pink exception
  for Material 3 Expressive (`#ede4ff` → `#ffe0e9`, label `#3c168f`,
  **10.06:1** and **10.03:1**). Filled button gradients keep white labels
  readable in OriginOS (`#2f4fd8` → `#3b63e8`, lowest stop **5.08:1**) and
  Material 3 Expressive (`#6d3df5` → `#8a35e0` → `#b32d5a`, lowest stop
  **5.73:1**). The red health chip and its state label use
  `--md-sys-color-on-error-container`. Real WebKit audit of all **6 light
  themes** — Light Default, Nord Light, Sakura Blossom, Liquid Glass (Apple),
  OriginOS (vivo), Material 3 Expressive (Google) — across the main view,
  conversation drawer, theme menu, model menu and answer comparison:
  **0 text contrast defect under 4.5:1**, 0 page error. The Cyberpunk small
  stats pill uses a lighter pink (`#ff5ca8`) so its 0.92 separators stay
  readable; the audit of all **7 dark themes** keeps **0 contrast defect**.
- **Comparison dialogs work from the keyboard.** In both **Comparer les
  modèles** and **Comparer les réponses**, each answer pane is a labelled
  scroll region (`role="region"`, `aria-labelledby` the column heading,
  `tabIndex=0`, `aria-busy` while streaming) with a 2 px focus ring; error
  panes use `role="alert"`; live status uses `role="status"`,
  `aria-live="polite"` and `aria-atomic="true"`; the model dialog is linked
  to its description with `aria-describedby`; and the keep buttons now name
  their answer (**Garder cette réponse: model** / **Garder celle-ci: Ancienne
  réponse** / **Réponse actuelle**). Real WebKit at 1024×768 and 390×844
  with saved long comparisons (3060 px scroll height, 413 px / 218 px visible
  pane): **8 Tab presses** in the model dialog and **3** in the answer dialog
  reach the first pane; `↑` scrolls **55 px** / **36 px** and `PageDown`
  reaches **385 px** / **210 px**; `Shift+Tab` stays inside; `Escape` returns
  focus to **Comparer les modèles** or **Comparer**; keeping a model answer
  returns focus to **Comparer les modèles** and keeping an older answer
  returns it to the composer when the opener disappears. `Tab`/`Shift+Tab`
  stay inside both dialogs, no page error and **0 contrast issue** in either
  dialog.
- **Comparison dialogs fit small screens.** On phones the two columns keep
  their full height (`flex-shrink: 0`) so the second model heading no longer
  overlaps the first **Garder cette réponse** button at **390×844**; a long
  saved comparison title stays inside its picker (`max-width: 100%`,
  `overflow: hidden`, ellipsis), so the dialog `scrollWidth` equals its
  `clientWidth` (**364 px** at 390×844, **974 px** at 1024×768) in both
  dialogs, including the long saved answer view.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **309 script files
  and 12 JSON files**. **844 tests pass** (9 more than 1.91.0: 4 in new
  `light-contrast-192.test.cjs`, 4 in new `compare-dialog-keys-192.test.cjs`
  and 1 new case in `dark-contrast.test.cjs`). Frontend build passes.
- **Real WebKit multi-size check and captures.** Real WebKit (Safari 18.2
  engine) runs at **320×568**, **360×640**, **375×667**, **390×844**,
  **744×1133**, **768×1024**, **820×1180**, **834×1112**, **912×1368**,
  **1024×768**, **844×390** landscape and **1280×800** desktop: **0
  page/console error**, `document.scrollWidth === innerWidth`, **0 clipped
  top-bar button** and the version reads **Studio 1.92.0** at every size;
  main view, drawer and theme menu have **0 contrast issue**. The theme menu
  fits the viewport with **Light Default** checked at 320×568, 390×844,
  768×1024, 834×1112, 1024×768 and 844×390, and `Escape` returns focus to its
  trigger; the drawer keeps `scrollWidth === clientWidth` and **0 button
  under 40 px** at 320×568, 390×844, 744×1133, 768×1024, 820×1180, 834×1112,
  1024×768 and 844×390 (close button 44×44 on phones, 40×40 on tablets and
  desktop). Captures (47 files): `192-{slug}-main.png` for the 12 sizes;
  `-drawer.png` at 320×568, 390×844, 744×1133, 768×1024, 820×1180, 834×1112,
  1024×768 and 844×390; `-theme-menu.png` at 320×568, 390×844, 768×1024,
  834×1112, 1024×768 and 844×390 plus `192-ipad-1024x768-theme-menu-dark.png`;
  `192-light-{main,drawer}.png` and
  `192-{light-nord,light-sakura,light-liquid-glass,light-originos,material-expressive}-{main,drawer}.png`;
  and `192-{1024x768,iphone-390x844}-{model-compare,model-compare-focus,answer-compare,answer-compare-focus}.png`.
- **GitHub issues:** no open issue was waiting for an answer during this
  release.

## [1.91.0] — 2026-12-17

### Keyboard menus, readable dark themes, import preview focus and Markdown drag-and-drop

- **Menus work from the keyboard.** The conversation row menu, **Export**
  menu, model picker and theme picker now share `utils/menuKeys.mjs` and expose
  `menu`/`menuitem` roles (`menuitemradio` with `aria-checked` for the theme and
  model choices). Opening with click, `Enter` or `Space` focuses the first
  item; opening with `ArrowUp` focuses the last one; the theme and model menus
  start on their checked choice. `ArrowUp`/`ArrowDown` wrap around,
  `Home`/`End` jump to the ends, `Escape` closes and gives focus back to the
  trigger with `aria-expanded="false"`, and `Tab` closes then lets focus move
  on after the trigger. Real WebKit at 1024×768: theme menu opens on its
  checked item (`Dark Default` in the final run, 13 items, `End` 12, `Home` 0,
  `ArrowUp` 12, `Escape` focus on the palette button), row menu opens on
  **Renommer** (8 items, `End` 7, `Escape` focus on the `…` button), export
  menu on **Markdown (.md)** (5 items, `ArrowDown` 1, `ArrowUp` 0, `End` 4,
  `Escape` focus on **Exporter**), model menu on the selected GGUF (3 items,
  `End` 2, `Escape` focus on the picker). `Tab` closes each menu with 0 open.
- **Open menus stay visible and opaque above the chat.** On phones and tablets
  `.top-status-bar` no longer clips its dropdown (`overflow: visible`) and sits
  above the chat header (`z-index: 60`); menu focus uses
  `focus({ preventScroll: true })`, and the theme, model and row menus use the
  solid `surface-container-high` surface. Real WebKit: the theme menu fits the
  viewport at **320×568**, **390×844**, **768×1024**, **834×1112**,
  **1024×768** and **844×390** landscape (for example 320×568: top 44, bottom
  442, left 22, right 312) with `barScrollTop 0` and **0 clipped top-bar
  button**; `Escape` returns focus to the palette trigger and closes it. The
  same check in dark mode at 320×568, 390×844, 834×1112, 1024×768 and
  844×390 gives an opaque background, the checked choice focused, `barScrollTop
  0`, 0 clipped button and **0 contrast issue**.
- **Dark themes keep 4.5:1 contrast.** Every dark palette now requests a dark
  native `color-scheme` (selects, number fields, scrollbars), defines solid
  `surface-container`, `surface-container-low`, `surface-container-high` and
  `error-container` tokens, a warning color and readable separators in the
  stats line (opacity 0.5 → 0.92). Dracula red is lighter (`#ff7a7a`), Dracula
  muted text (`#aab5d8`), Cyberpunk error (`#ff4d4d`), OLED error (`#f56565`)
  and the dark AI avatar gradient are tuned; the cleanup age field in the
  drawer is a 34 px themed control (44 px on touch phones). Real WebKit audit
  of all **7 dark themes** — Dark Default, Dracula Classic, Cyberpunk Neon,
  Emerald Forest, OLED Pitch Black, Liquid Glass Dark (Apple), OriginOS Dark
  (vivo) — across the conversation drawer, conversation view, theme menu,
  model menu and export menu: **0 text contrast defect under 4.5:1**, 0 page
  error. The Dark Default theme menu at 320×568, 390×844, 834×1112, 1024×768
  and 844×390 also has 0 defect.
- **The import preview keeps keyboard focus.** The preview is focused itself
  when it opens and `Tab`/`Shift+Tab` stay inside it (the focus trap now sends
  `Tab` to the first control and `Shift+Tab` to the last when the dialog itself
  has focus). `Escape`, the close button, **Annuler** and the backdrop close it
  and always return focus to **Importer (.md)**. Real WebKit at 390×844 and
  1024×768: preview focused on open, 6 `Tab` presses stay inside, `Escape`
  returns focus to **Importer (.md)** with the drawer still open, and an
  unreadable file shows **Import impossible** with the same focus behaviour.
  Confirming an import closes the preview and the drawer and shows
  **Conversation importée — Depose test · 2 messages**.
- **Drop a Markdown file anywhere on the conversation drawer.** Dragging a
  file over the open drawer shows a dashed opaque drop target (**Déposez le
  fichier Markdown ici — L’aperçu s’ouvre avant toute sauvegarde.**), clears on
  drag leave, and dropping opens the same preview as the Import button. The
  preview now shows the file name and size (measures: `drop-191.md` 86 B,
  `apercu-191.md` 65 B), the drawer footer explains the gesture, and the three
  new sentences are translated in the French catalog. Synthetic drag-and-drop
  in real WebKit at 390×844 and 1024×768: overlay fits the screen, preview
  shows `apercu-191.md | 65 B`, is focused, fits the viewport and `Escape`
  returns focus to **Importer (.md)**; a dropped `drop-191.md` confirmed with
  **Importer la conversation** imported its 2 messages and closed the drawer.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, **307 script files
  and 12 JSON files**. **835 tests pass** (15 more than 1.90.0: 6 in new
  `menu-keys.test.cjs`, 4 in new `dark-contrast.test.cjs`, 4 in new
  `ui-191.test.cjs` and 1 new case in `focus-trap.test.cjs`). Frontend build
  passes. Real WebKit (Safari 18.2 engine) runs at **320×568**, **360×640**,
  **375×667**, **390×844**, **744×1133**, **768×1024**, **820×1180**,
  **834×1112**, **912×1368**, **1024×768**, **844×390** landscape and
  **1280×800** desktop: **0 page/console error**, `document.scrollWidth ===
  innerWidth`, **0 clipped top-bar button** and the version reads **Studio
  1.91.0** at every size. Drawer search at 320×568, 390×844 and 834×1112:
  `scrollWidth === clientWidth`, 40×40 Clear button, 0 button under 40 px.
  Captures (59 files): `191-{slug}-main.png` for the 12 sizes;
  `-drawer.png` at 320×568, 390×844, 744×1133, 768×1024, 820×1180,
  834×1112, 1024×768 and 844×390; `-theme-menu.png` at 320×568, 390×844,
  768×1024, 834×1112, 1024×768 and 844×390; `-theme-menu-dark.png` at
  320×568, 390×844, 834×1112, 1024×768 and 844×390;
  `191-{390x844,1024x768}-import-drop.png` and `-import-preview.png`;
  `191-1024x768-theme-menu-keyboard.png`, `-export-menu.png` and
  `-model-menu.png`; `191-light-{main,drawer}.png`; and for the 7 dark themes
  `191-{dark,dark-dracula,dark-cyberpunk,dark-forest,dark-oled,dark-liquid-glass,dark-originos}-{main,drawer}.png`
  plus `191-dark-{theme-menu,model-menu,export-menu}.png`,
  `191-dark-dracula-theme-menu.png` and `191-dark-oled-theme-menu.png`.
- **GitHub issues:** no open issue was waiting for an answer during this
  release.

## [1.90.0] — 2026-12-17

### Readable drawer filters, tiny-phone header, opaque Safari dialogs, keyboard focus, search Escape and 40 px touch targets

- **Drawer filters and sort values no longer clip.** The search type/source
  filters, the sort select and the model filter now stack their label above a
  full-width select instead of squeezing both on one line. Real WebKit at
  **320×568**, **360×640**, **390×844** and **834×1112**: every selected value
  fits (for example **Toutes les sources** 128 px in 156 px at 390×844 and 308
  px at 360×640; **Date (plus récente)** 136 px in 155 px and 308 px). The
  panel `scrollWidth` equals its width at all four sizes (before: 363 vs 360
  at 360×640). Search and sort controls are 46 px tall on touch screens so the
  16 px value and its label stay readable.
- **Tiny and short phones keep a compact one-row chat header.** Phones up to
  360 px wide, phone portraits up to 680 px tall and phone landscape use the
  single-row scrollable chat header. At **320×568** the header drops from 259 px
  to **53 px**, the messages area grows from 18 px to **132 px**, the chat no
  longer starts scrolled 92 px down and the first message is visible. At
  **360×640** the header goes from 209 px to 53 px and messages grow from 68 px
  to **224 px**; at **375×667** messages grow from 95 px to **251 px**. At
  320 px the model picker is 140 px so its name and arrow stay on screen (right
  edge **298 of 320**, before 343). **390×844** keeps the full header (209 px,
  272 px of messages) and landscape keeps its 49 px header.
- **Dialogs are opaque and readable in Safari.** Safari here does not blur
  behind a translucent dialog, so page text showed through the answer
  comparison. Dialogs and sheets now layer the theme surface over the solid
  theme background (`rgb(248, 250, 252)` in the default light theme, same tint
  as before but fully opaque). Applied to `.app-dialog` (confirm/alert,
  shortcuts, answer and model comparison, path browser), guided models,
  first-launch, getting-started guide, coach sheet, setup wizard and Jarvis
  panel. Comparison dialog measurements stay inside the screen: **366×645** at
  390×844, **351×643** at 375×667, **786×429** at 834×1112, both **Garder
  celle-ci** buttons in view.
- **Keyboard focus stays inside open dialogs.** New shared helper
  `utils/focusTrap.mjs` wraps `Tab`/`Shift+Tab` between the first and last
  control, sends focus back inside if it escaped, and keeps focus on the dialog
  when it has no control. Real WebKit (Safari 18.2 engine): the drawer opens
  with focus inside at both sizes — on the dialog itself at 390×844 so the
  phone keyboard stays closed, on the search field at 834×1112 — 6 Tab presses
  stay inside the drawer, 7 stay inside the answer comparison and 5 stay inside
  the shortcuts sheet. Closing gives focus back to the opener (**Open
  conversations**, **Comparer**, or the composer textarea after `Ctrl+/`), and
  `Escape` on a row menu returns focus to its `…` button. The model comparison
  dialog and the app confirm/alert dialog use the same helper and focused
  return path (covered by the four helper unit tests and the structure test;
  they were not opened in this WebKit run).
- **Escape clears the conversation search before closing the drawer.** In the
  search field, `Escape` with text empties the field and hides the filters while
  the drawer stays open; a second `Escape` closes the drawer and returns focus
  to **Open conversations**. Measured on 390×844 and 834×1112.
- **Remaining touch targets reach 40 px on tablets (44 px close on phones).**
  Tablet touch now gives 40 px to the top-bar server action and Activity
  button, **Export Markdown** (its inline 32 px minimum was winning), the
  settings toggle, message actions (Copy/Edit/Regenerate were 18 px tall), the
  attach button and drawer row actions (36 px → **40×40**). The phone drawer
  close button is **44×44** (was 32×44); the tablet close button is 40×40. Real
  WebKit: **0 visible button or select under 40 px** in the top bar and chat at
  390×844, 834×1112, 1024×768 and 844×390, **0 button under 40 px** in the
  drawer at 320×568, 360×640, 390×844 and 834×1112, and **0 clipped top-bar
  button** at every size.
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, 303 script files
  and 12 JSON files. **820 tests pass** (10 more than 1.89.0: 6 in new
  `ui-190.test.cjs` and 4 in new `focus-trap.test.cjs`). Frontend build passes.
  Real WebKit runs at **320×568**, **360×640**, **375×667**, **390×844**,
  **744×1133**, **768×1024**, **820×1180**, **834×1112**, **912×1368**,
  **1024×768** and **844×390** landscape: **0 page error**, no horizontal
  overflow and the version reads **Studio 1.90.0**. Captures:
  `190-iphone-320x568-main.png`, `-search.png`; `190-iphone-360x640-main.png`,
  `-search.png`; `190-iphone-se-375x667-main.png`, `-answer-compare.png`;
  `190-iphone-390x844-main.png`, `-search.png`, `-answer-compare.png`;
  `190-iphone-landscape-844x390-main.png`, `-drawer.png`;
  `190-ipad-mini-744x1133-main.png`, `-drawer.png`;
  `190-ipad-768x1024-main.png`, `-drawer.png`;
  `190-ipad-820x1180-main.png`, `-drawer.png`;
  `190-ipad-834x1112-main.png`, `-search.png`, `-answer-compare.png`;
  `190-ipad-912x1368-main.png`; `190-ipad-1024x768-main.png`, `-drawer.png`.

## [1.89.0] — 2026-12-17

### Safari and tablet layout, readable phone model picker, drawers and dialogs that fit, one-tap search Clear

- **Real WebKit (Safari 18.2) runs at phone, tablet and landscape sizes.**
  Playwright WebKit 1.49.1 drove the built studio at **390×844**, **375×667**,
  **744×1133**, **834×1112**, **1024×768** and **844×390** landscape: **0 page
  error** on every size and `document.scrollWidth === window.innerWidth` each
  time. The shell height now follows `--app-visible-height` (from
  `visualViewport`) with `100dvh` fallbacks on `body`, `.app-container`, the
  sidebar and the conversation drawer, so an iPad Safari toolbar no longer
  hides the composer. The top bar, sidebar and drawer header keep their content
  out of the status bar with `env(safe-area-inset-top)` (0 px change on a
  desktop).
- **Touch tablets get 16 px fields, so Safari no longer zooms on focus.**
  Every input, select and textarea is 16 px under `(hover: none) and (pointer:
  coarse)`. Real WebKit run with touch at 834×1112 and 1024×768: **0 field
  under 16 px** (baseline 1.88.0: the composer language select at 834 px and
  four drawer fields — search, sort, model filter, export/import
  instruction). Touch tablets also get 40 px top-bar, chat-header and drawer
  controls; the 834 px composer counter stays on one compact line.
- **Phone model picker keeps the model name.** On 390×844 and 375×667 the
  picker had collapsed to a chevron while the state chip and **Load Model**
  stayed on the same line (the name was invisible and the chevron touched
  **Not loaded**). The phone rule gives the picker `flex: 1 1 150px; min-width:
  140px`. Measured label at 390×844: **176 px** (`qwen2.5-0.5b-instruct-q…`),
  161 px at 375×667; `Load Model` moves to its own line and nothing overlaps
  (`189-iphone-390x844-main.png`).
- **Modals stay inside the viewport and scroll their whole content.**
  `.app-dialog`, `.chat-compare-dialog`, `.shortcuts-sheet`, `.guided-models`
  and `.path-browser-dialog` use a visible-viewport `max-height` with
  `overflow-y: auto`; `.chat-compare-keep` no longer draws over the next
  answer. Real WebKit: answer comparison **366×645 at y=100** on 390×844 and
  **351×643 at y=12** on 375×667, both **Garder celle-ci** buttons fully in
  view (1.88.0 at 375×667: the second button painted outside, bottom 669 vs
  667); on 844×390 the **796×342** dialog scrolls inside the screen. The
  comparison backdrop is now `z-index: 950`, above the floating Jarvis button
  (`z-index: 940`): `elementFromPoint` on the Jarvis button returns the
  backdrop, so the button no longer covers the comparison dialog. Setup
  wizard, first-launch, guide, coach sheet and Jarvis panel also get
  `100dvh`/visible-height limits and `-webkit-backdrop-filter`; 15 missing
  `-webkit-backdrop-filter` declarations were added.
- **Drawers adapt instead of clipping.** On phones up to 640 px the
  conversation drawer is full screen (390×844: 390×844); above 640 px and in
  the phone shell it is a **420 px side sheet** (744×1133: x=324, w=420;
  844×390: x=424, w=420, rounded left edge) and a 410 px sheet in the tablet
  shell (834/1024). On a short screen (height ≤640 px, phone landscape or
  keyboard open) the whole drawer scrolls: at 844×390 the panel is 390 px tall
  with **scrollHeight 807**, so search, filters and **Raccourcis** are
  reachable. The search field is no longer auto-focused on phones/short
  screens, so the keyboard does not pull the drawer past its title. Phone
  landscape uses the phone shell: top bar **56 px on one row**, compact
  **49 px** chat header that scrolls sideways, composer bottom at 390, no
  document overflow; 932×430 also passes with 0 error.
- **Visible fixes found while testing.** On phones the **Effacer Esc** pill
  overlapped the floating Jarvis button once the draft was non-empty; the
  phone composer meta now reserves 52 px on the right — measured at 390×844:
  Clear x=228..321, Jarvis x=336..380, **no overlap**. On touch tablets the
  composer hint reserves 64 px for Jarvis; the top bar with a loaded, generating
  model has **0 clipped element** at 390, 834, 1024 and 844×390 (mocked
  `/api/llm/status` generating).
- **One-tap Clear in the conversation search.** As soon as the search has text,
  a **Clear** button (translated **Effacer**, 40×40 px on touch) empties the
  field and restores the full list; the duplicate native WebKit cancel button
  is hidden. Real run: typing `pomme` showed the button, tapping it emptied
  the field and brought back the 4 conversations
  (`189-iphone-390x844-search-clear.png`, `189-ipad-834x1112-search-clear.png`).
- **Lint, tests and build.** `node scripts/lint.cjs`: OK, 300 script files and
  12 JSON files. **810 tests pass** (8 more than 1.88.0), including new
  `safari-tablet-189.test.cjs`. Frontend build passes. Captures:
  `189-iphone-390x844-main.png`, `-search-clear.png`, `-answer-compare.png`,
  `-draft-clear.png`; `189-iphone-se-375x667-answer-compare.png`;
  `189-iphone-landscape-844x390-main.png`, `-drawer.png`;
  `189-ipad-mini-744x1133-main.png`, `-drawer.png`;
  `189-ipad-834x1112-main.png`, `-answer-compare.png`, `-search-clear.png`;
  `189-ipad-1024x768-main.png`, `-drawer.png`.

## [1.88.0] — 2026-12-17

### Permanent export/import instruction, search filters, saved comparisons, 834 px counter and “Clé retirée”

- **One permanent instruction for exports and imports.** The conversation drawer
  has a **Consigne permanente pour l’export et l’import** field with an
  **Instruction active** badge. It is stored in the browser
  (`chat.exportImportInstruction`), added to every following Markdown, text,
  JSON and clipboard export, and applied to every following import after the
  preview. Real HeadlessChrome 131 run: typed `Réponds toujours en français.`,
  the Markdown export of *Alpha recherche* contained `**Permanent instruction:**`
  and the instruction (`Alpha-recherche-2026-12-17.md`, 356 B); importing
  *Conversation importee 188* showed **CONSIGNE PERMANENTE** and the
  **Consigne export/import** badge in **Aperçu avant import**, then saved the new
  thread with 2 messages and `chatSettings.systemPrompt` set to the instruction.
  The field kept its value after reload. Captures:
  `188-export-import-preview-1280x800.png`,
  `188-export-import-loaded-1280x800.png`.
- **Search results filter by type and by source.** While a search is active, the
  drawer shows **Type** (**Tous les types**, **Titres**, **Messages**) and
  **Source** (**Toutes les sources**, **Vos messages**, **Réponses de
  l’assistant**), plus **Réinitialiser les filtres** when one is active. Server
  search now returns title-only matches too, with no invented message passage,
  and keeps the message passage when both match. Real run with seeded chats:
  `pomme` found *Alpha recherche* and *Chercher pomme dans le titre*; **Titres**
  kept only the title match; **Réponses de l’assistant** showed **Aucun résultat
  avec ces filtres**; **Vos messages** kept only *Alpha recherche*
  (`188-search-filters-1280x800.png`).
- **Saved comparisons reload without calling a model.** Answer comparisons and
  model comparisons are stored locally (`studio.savedComparisons`, max 20) with
  a selector, **Enregistrer la comparaison** and delete. Real run: comparison of
  *Lyon est la capitale.* and *Paris est la capitale.* saved with **Comparaison
  enregistrée.**, then reopened from the saved list with **Comparaison
  enregistrée chargée.** and both answers restored
  (`188-saved-comparison-1280x800.png`). A saved model comparison reloaded the
  question and both model answers without running a model
  (`188-saved-model-comparison-1280x800.png`).
- **Compact token counter at 834 px.** The composer meta line stays on one
  compact row between 821 and 900 px. Measured at 834×1112: page width 834,
  document scroll width 834, token line `≈ 106 jetons` from x=342 to x=704 and
  **Effacer Esc** from x=708 to x=790, with no overflow
  (`188-counter-834x1112.png`).
- **A removed API key is shown as “Clé retirée”.** Removing a cloud key in
  **Chat start** clears it and shows **Clé retirée**, kept across reload; in
  **Agent studio**, a saved key can be removed and is then shown as **Clé
  retirée** while the server key is deleted (real run: `apiKeys` empty after
  removal). The Code Agent server key label uses the same state. Captures:
  `188-key-removed-chatstart-1280x800.png`,
  `188-key-removed-agentstudio-1280x800.png`.
- **Lint and tests.** `npm run lint` checks 299 script files and 12 JSON files
  (OK). **802 tests pass**, 28 more than 1.87.0, including new
  `export-import-instruction.test.cjs`, `search-filters.test.cjs`,
  `saved-comparisons.test.cjs`, `compact-counter-834.test.cjs` and
  `api-key-removed.test.cjs`. Frontend build passes. Real HeadlessChrome 131
  check: **0 page error**.

## [1.87.0] — 2026-12-16

### Real Firefox runs, third-party Markdown import, permanent instruction, tab-close recovery and composer tools

- **Real chat paths replayed in Firefox 132 headless with Qwen2.5 0.5B loaded.**
  Playwright drove Firefox through the real UI and `llama-server` with
  `qwen2.5-0.5b-instruct-q4_k_m.gguf`: **Maj+Entrée** kept two draft lines
  (`Première ligne\nDeuxième ligne`) without sending; **Entrée** showed the stop
  button and the model answered **« Bonjour! »**; **Échap** stopped a streaming
  answer, kept its partial text and showed **Arrêtée · 26 tokens**; **Ctrl+K**
  focused the search, found *Recette raccourcis* and highlighted **clavier**;
  the health chip was green with the response time and RAM
  (`7 ms RAM 1.3/7.8 GB`), turned red **Modèle déchargé** after unloading the
  model and came back green **En marche** after reloading it; stopping the server
  process showed red **Serveur muet · Aucune réponse** and the offline banner
  (`187-firefox-health-red-server-muted-1280x800.png`). **0 page error**. The
  same new flow also passed in HeadlessChrome 131 (`187-chromium-*`). Captures:
  `187-firefox-health-ok-1280x800.png`,
  `187-firefox-enter-send-1280x800.png`,
  `187-firefox-escape-stop-1280x800.png`,
  `187-firefox-ctrl-k-search-1280x800.png`,
  `187-firefox-health-red-unloaded-1280x800.png`.
- **Third-party Markdown import with preview and clear error reasons.** Any
  Markdown file can be imported, not only a studio export: role headings in
  English or French (`## Utilisateur`, `## Assistant`, `**User:**`, `User:`) split
  the conversation, and a file with no speaker labels becomes one user message
  with a warning. Headings `#`, lists, fenced code blocks (including blank lines
  inside code) and quotes are kept. The preview keeps line breaks, shows the
  title, model, message count and roles. Real Firefox import of
  *Étapes de déploiement* (no metadata, French roles): preview showed 2 messages
  `UTILISATEUR` / `ASSISTANT`, confirmed **Conversation importée**, the thread
  opened with both messages and the server kept the list, code and quote
  (`187-firefox-import-third-party-preview-1280x800.png`,
  `187-firefox-import-third-party-loaded-1280x800.png`). Plain Markdown *Guide
  rapide* previewed as one user message with its warning
  (`187-firefox-import-plain-preview-1280x800.png`). A binary file showed
  **Import impossible** and « Le fichier n’est pas du texte lisible. Choisissez
  un fichier Markdown UTF-8. » with no Import button
  (`187-firefox-import-unreadable-1280x800.png`).
- **Permanent instruction field, saved, sent to the model and visible in exports.**
  The conversation settings field is labelled **Consigne permanente**, states
  that it is saved with the conversation, sent with every message and visible in
  exports, and shows an **Instruction active** badge. With
  `Réponds uniquement par le mot BANANE.` set, real Qwen answered **« Banane. »**;
  the server saved `chatSettings.systemPrompt`, the Markdown export contained
  `**Permanent instruction:**` followed by the quoted instruction, and
  re-importing that export showed **CONSIGNE PERMANENTE** in the preview without
  turning it into a message, then restored the field. Captures:
  `187-firefox-system-prompt-settings-1280x800.png`,
  `187-firefox-system-prompt-answer-1280x800.png`,
  `187-firefox-system-prompt-export-preview-1280x800.png`,
  `187-firefox-system-prompt-imported-1280x800.png`. Markdown, HTML, clipboard,
  server Markdown and server text exports include the instruction.
- **Closing the tab during a generation and reopening it.** Real Firefox run with
  Qwen: closing the tab while an answer streamed and reopening it showed the
  stop button, restored both rows and the answer kept growing until **Terminée**,
  saved with `status: complete` (`187-tab-close-running-1280x800.png`). Closing
  the tab, waiting until the server job reached `done` (1,024 tokens), then
  reopening: no stop button, no **Arrêtée**, the full answer ending with the
  text produced while the tab was closed, **Terminée** and `status: complete`
  (`187-tab-close-finished-1280x800.png`). A new regression test locks the
  finished-job branch.
- **Draft token counter and clear button with Escape.** A line under the text
  box shows `≈ N jetons` for the current draft and its attachments. When the
  draft is not empty and no generation is running, an **Effacer Esc** button is
  shown; **Esc** clears the field without touching the conversation and the
  button disappears. While a generation runs, **Esc** still stops it. Real
  Firefox: `Première ligne\nDeuxième ligne` showed `≈ 8 jetons` and the clear
  button (`187-firefox-shift-enter-token-clear-1280x800.png`), then Esc cleared
  the field. Shortcut sheet, Help guide and README describe the new Escape
  behaviour.
- **Import preview readability.** Preview excerpts keep Markdown line breaks
  and paragraphs wrap with `white-space: pre-wrap`, so lists, quotes and code
  blocks are readable before import.

## [1.86.0] — 2026-12-16

### Real-model shortcut checks, threaded replies, Markdown import, health chip and conversation sort/filter

- **Keyboard shortcuts replayed with Qwen2.5 0.5B really loaded in the browser.**
  A real `llama-server` process loaded `qwen2.5-0.5b-instruct-q4_k_m.gguf`
  (SHA-256 verified) in Chromium, then Playwright pressed the keys: **Maj+Entrée**
  kept `Première ligne\nDeuxième ligne` in the draft without sending
  (`186-shift-enter-1280x800.png`); **Entrée** sent the question, showed the
  stop button, and the model answered `Bonjour!` (`186-enter-send-1280x800.png`);
  **Échap** stopped a long answer while it was streaming, kept the partial
  text and showed **Arrêtée · 32 tokens · 21.2 tok/s** with **0 page error**
  (`186-escape-stop-1280x800.png`); **Ctrl+K** opened the conversation drawer,
  focused the search field, found *Recette raccourcis* and highlighted
  `clavier` (`186-ctrl-k-search-1280x800.png`). No shortcut needed a fix.
- **Reply inside an existing conversation from a search result.** Each search
  passage now has a **Répondre** button. It opens that same conversation at
  the found message and shows the message above the composer as context
  (`186-reply-context-1280x800.png`). The sent message keeps the quoted excerpt
  (`RÉPONSE À VOTRE MESSAGE`) and the model receives the found message in its
  prompt so it continues the thread. Real Qwen run: asked to explain which
  shortcut stops generation, the model answered **« La commande qui arrête la
  génération est Échap. »** in the same chat; the conversation count stayed
  at 6, the server saved 4 messages in `chat_raccourcis` and kept
  `replyTo: { messageIndex: 0, role: "user", excerpt: "Comment utiliser le
  clavier dans le studio ?" }` (`186-reply-answer-1280x800.png`).
- **Import a conversation from a Markdown export, with a preview before
  validation.** The drawer has **Importer (.md)**. It reads both studio
  Markdown exports (server export with dates, model, stats, thinking and
  sources; browser export), keeps fenced code intact even when it contains a
  `## Assistant` line, refuses empty or multi-conversation files, and shows a
  preview modal with the title, model, message count and each message before
  anything is saved. Real browser run: exported *Recette raccourcis* from the
  server, chose the real `.md` file, saw its title, 4 messages and roles in
  **Aperçu avant import** (`186-import-preview-1280x800.png`), clicked
  **Importer la conversation**, got **Conversation importée** (`186-import-done-1280x800.png`),
  and the new thread opened with its 4 messages while the server list went
  from 6 to 7 conversations (`186-import-loaded-1280x800.png`).
- **Health indicator in the top bar.** A chip shows the measured `/api/health`
  response time (in ms) and the readable memory use (`RAM 1.1/7.8 GB`) with a
  green dot. The dot turns red with a clear label **Modèle déchargé** when the
  model is unloaded (real stop: red `rgb(192, 38, 78)`, state **Arrêté**,
  `186-health-red-model-unloaded-1280x800.png`) and **Serveur muet** with
  **Aucune réponse** plus the offline banner when the server process stops
  (`186-health-red-server-muted-1280x800.png`). At 834×1112 the compact chip
  and the drawer have **0 horizontal overflow**
  (`186-health-834x1112.png`, `186-drawer-sort-filter-834x1112.png`). Starting
  the model again from the top bar brought the green chip and **En marche**
  back.
- **Sort conversations by date, title or size, and filter by model.** The
  drawer has **Trier** (Date, Titre, Taille) and **Modèle** (Tous les modèles
  or one model). Pinned chats stay first; sorting by size shows each size.
  Real browser run: title order `Alpha court`, `Écho moyen`, `Zèbre long`;
  size order `Zèbre long`, `Écho moyen`, `Alpha court`; the `smollm2` filter
  showed only `Alpha court` and the `qwen2.5` filter hid it again
  (`186-sort-filter-1280x800.png`).
- **Lint and tests.** `npm run lint` checks 287 script files and 12 JSON files
  (OK). **774 tests pass**, 16 more than 1.85.0 (16 new tests in
  `conversation-reply.test.cjs`, `conversation-import.test.cjs`,
  `top-health-indicator.test.cjs` and `conversation-sort-filter.test.cjs`).
  The frontend build passes.

## [1.85.0] — 2026-12-16

### Tablet checks, messages search, shortcuts, GGUF from the key, saved choices and 30-day cleanup

- **Tablet captures at 834×1112 and 1280×800 with automatic overflow checks.**
  Twenty real captures in `shots/` (`185-chat-*`, `185-conversations-*`,
  `185-search-*`, `185-jump-*`, `185-compare-*`, `185-interrupted-*`,
  `185-settings-*`, `185-shortcuts-*`, `185-models-*`, `185-browse-*`)
  cover 10 screens in each viewport, in French with Material 3 Expressive.
  The script checks every visible box, the document width and clipped text
  automatically: **0 overflow, 0 page error**. It found one real break: at
  834 px the top bar server status was wider than its space and slid under
  the telemetry chips. Tablet widths now hide the secondary labels so
  **Arrêté** and its button stay whole.
- **Search every message with the word highlighted and a direct jump.** The
  conversation list searches all saved messages on the server, ignores case
  and accents, shows the passage around the match with `<mark>`, and opens
  the conversation at that message with a visible outline. A real browser run
  pressed **Ctrl+K**, found **hash** in *Recette locale*, and landed on the
  answer containing `hash SHA-256` with the message highlighted.
- **Keyboard shortcuts and the small help sheet.** The help window lists all
  11 keys: **Enter** sends, **Shift+Enter** adds a new line, **Escape** stops
  the reply, **Ctrl+K** searches, **Ctrl+Shift+K** opens the palette, plus new
  chat, export, sidebar, theme, Jarvis and the sheet itself. Real browser
  checks: **Shift+Enter** kept `ligne une\nligne deux` in the draft without
  sending, **Ctrl+K** focused the search field, **Ctrl+/** opened the sheet
  with 11 rows and **Escape** closed it. The key handlers and the sheet read
  the same list (11 tests in `shortcuts.test.cjs` and the UI tests).
- **Pick a GGUF already on the key, without downloading it.** **Model Manager →
  Import a GGUF already on this disk** has a **Browse this key** button. The
  dialog lists only folders and `.gguf` files inside the key or its mounted
  volumes, starts on the key, and refuses any path outside it. Picking a file
  runs the real checks before any copy. A broken file gets the clear French
  message **« Ce fichier n’est pas un modèle GGUF : son en-tête est absent. »**;
  an unreadable file returns `IMPORT_PATH_UNREADABLE` **« This file cannot be
  read. Check its permissions. »** (shown in French in the UI). A real browser
  import copied a 368.5 MB file from the key, hashed the source before the
  copy, hashed the written bytes again, matched both, and wrote
  `hashVerified: true` with SHA-256
  `48ab3034d0dd401fbc721eb1df3217902fee7dab9078992d66431f09b7750201`.
  A byte change during the copy is refused and the partial file is removed.
- **Theme, preferred model, context size and work folder stay saved.**
  `app/config/ui-settings.json` now keeps `preferredModel` and `workFolder`
  with the theme and `textSettings.contextSize`. Settings has a **Work folder**
  field for the Code Agent and a **Reset all settings** button with
  confirmation. Real browser check: changed to dark theme, Qwen2.5 0.5B,
  2,048-token context and a new work folder, stopped and restarted the server,
  opened a fresh browser with empty `localStorage`: all four came back. After
  **Tout remettre par défaut** the API showed an empty preferred model, an
  empty work folder, context `0` and the system theme; the page showed
  **Aucun (premier modèle)** and **Automatique**.
- **Delete conversations older than 30 days.** The conversation list has a
  **Delete > 30 days** button. It asks for confirmation with the exact count,
  deletes only chats older than 30 days (recent empty chats stay), shows the
  deleted count with **Undo**, and keeps the undo copy byte-identical. A real
  browser run confirmed **« 2 conversations seront supprimées. 2 de plus de
  30 jours. »**, deleted the 45-day and 120-day chats, kept the recent empty
  chat, showed **2 conversations supprimées**, then restored both chats with
  **Annuler**.
- **Lint and tests.** `npm run lint` checks 280 script files and 12 JSON files
  (OK). **758 tests pass**, 14 more than 1.84.0. The frontend build passes.

## [1.84.0] — 2026-12-16

### Phone and large-screen checks, one-file export, exact resume and local server control

- **The main screens now pass at 390×844 and 1920×1080.** Ten real captures in
  `shots/` (`184-chat-*`, `184-conversations-*`, `184-compare-*`,
  `184-interrupted-*`, `184-models-*`) use Material 3 Expressive and French.
  The capture script checks every visible box, the document width and hidden
  overflow automatically: **0 overflow, 0 page error**. It found one real
  break: a long GGUF name was squeezed into a 51 px column on the phone. The
  load and delete buttons now move under the name, so
  `qwen2.5-0.5b-instruct-q4_k_m.gguf` keeps a readable line.
- **Export every conversation in one Markdown file.** The conversation list
  has **Tout exporter (.md)**. The file starts with the export date, the number
  of conversations, the number of messages and every model, then keeps each
  conversation with its model and per-answer statistics. A real browser export
  of three conversations produced `All-conversations-2026-12-16.md` with all
  three titles, both models, the interrupted answer and the completed answers.
- **Copy one whole conversation.** Each row menu has **Copier la conversation**.
  The clipboard text keeps the title, model, message count, every message and
  its statistics. A real browser copy produced 954 bytes with the title, model,
  both messages and `Stats: complete · 48 tokens`.
- **Continue resumes from the exact saved text.** The old plan cut the partial
  answer at its last full sentence. It now keeps the incomplete tail. A real
  SmolLM2 continuation started with the exact saved text
  **« Le petit robot posa sa lampe sur le bureau et commença à trier les câbles.
  Il avait presque fini quand la »**, added new words, and kept one user message
  and one assistant message.
- **The top bar shows and controls the local model server.** It shows **Serveur
  local**, **En marche** or **Arrêté**, the real port (`:10086` or `:28121`),
  the loaded model and one **Arrêter** / **Démarrer** button. On a phone the
  strip moves to its own row. A real browser stop changed the API to
  `ready: false` and the bar to **Arrêté**; Start brought it back to
  `ready: true` and **En marche**.
- **A full disk is reported and the answer stays.** A real 64 KiB tmpfs test
  fills the chat-history disk after the answer starts. The server returns
  **507 ENOSPC** with **« The disk is full… The previous copy is still intact. »**,
  and the old conversation file stays readable. In the real browser the answer
  (1,800 characters) stayed on screen and the French banner **« La réponse
  n’est pas enregistrée sur la clé »** appeared with **Réessayer**. The server
  now names ENOSPC as a full disk instead of only showing the raw code.
- **Lint and tests.** `npm run lint` checks 278 script files and 12 JSON files
  (OK). **744 tests pass**, 10 more than 1.83.0. The frontend build passes.

## [1.83.0] — 2026-12-16

### Context window choice, real network cut resume, parallel compare and stopped-server recovery

- **Choose the context window before loading a model.** Each text model card
  offers **2,048 / 4,096 / 8,192 / 16,384 / 32,768 tokens**, shows the estimated
  memory and the maximum read from the GGUF metadata, and disables **Load**
  with an inline warning when the window is too large. The memory estimate now
  grows with the window (Qwen2.5 0.5B: 553 MB, 586 MB, 657 MB, 797 MB, 1.0 GB;
  SmolLM2 360M: 435 MB, 461 MB, 516 MB, 627 MB, 811 MB). The server refuses an
  unsupported value with `400 CONTEXT_NOT_SUPPORTED` **before** unloading the
  active model. Real checks: Qwen2.5 0.5B metadata reports 32,768 tokens,
  SmolLM2 360M reports 8,192; SmolLM2 at 16,384 was refused by the API and
  showed **« Ce modèle supporte au maximum 8 192 jetons. Choisissez une fenêtre
  plus petite. »** with Load disabled; selecting 8,192 and clicking Load wrote
  `contextSize: 8192` in the running server in all five theme passes. Tests in
  `gguf-context.test.cjs`, `context-choice-api.test.cjs` and
  `context-choice-ui.test.cjs` cover the parser, refusal and picker.
- **A real Hugging Face download survives a hard network cut.** With a
test-only local TCP relay (TLS passed through to the real hosts, so the real
Hugging Face certificate was verified) the live connection to
`us.aws.cdn.hf.co` was killed after **20,062,683 bytes** during the real
**SmolLM2 135M Instruct Q4_K_M** download (105,454,432 bytes, SHA-256
`2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d`). New
connections were refused for 6.5 s: the first attempt exhausted its retries,
kept a **11,763,549-byte `.part`**, and failed cleanly. After the network
returned, a second request logged **« Resuming … at 11.2 MB »**, completed the
file at **105,454,432 bytes**, and the recomputed SHA-256 matched Hugging
Face byte for byte. The temporary test model was deleted afterwards. The
unit test `download-network-cut.test.cjs` also covers the hard cut, Range
resume and identical hash.
- **Compare two models in parallel, live side by side.** One question starts
both models on two temporary `llama-server` processes (ports 10086 and 28121);
the dialog polls the job every 300 ms and shows both answers, both statuses and
both token rates while they are written. Stopping cancels both streams, and
the previous model is restored afterwards. In the real five-theme pass Qwen2.5
0.5B and SmolLM2 360M both showed **Écriture…** with live rates (for example
41.1 tok/s and 20.0 tok/s), then finished with real first-token times, durations
and rates (SmolLM2 16.9 tok/s, 117 tokens, 7.35 s; Qwen2.5 16.1 tok/s, 122
 tokens, 8.25 s in Liquid Glass clair) and the server restored SmolLM2 every
time. `compare-stream-api.test.cjs` proves overlapping streams, `compare-stream-ui.test.cjs` keeps the live polling UI and `llm-compare.test.cjs` covers a
missing timings block by keeping the live rate.
- **A stopped server is shown clearly and can be retried.** During real
SmolLM2 generations in all five themes the `llama-server` process was killed
with `SIGKILL`. The alert **« Modèle local arrêté »** appeared, the answer
switched to **« Interrompu ici »** with the kept partial text when present (6
and 15 tokens; otherwise **« Le serveur s'est arrêté avant le premier mot.
Réessayez cette réponse. »**), an **Interrompu** statistics pill, and no answer
left in **streaming**. **Réessayer** (and **Continuer** when text existed)
reloaded the model automatically and finished the answer in every theme;
four new tests in `chat-server-stop.test.cjs` cover the stopped-backend error,
interrupted state and retry wiring.
- **Captures in all five signature looks.** Fifteen new screenshots in `shots/`
(1280×1000, French): `183-context-*.png`, `183-compare-*.png` and
`183-interrupted-*.png` for Liquid Glass light and dark, OriginOS light and
dark and Material 3 Expressive. Each shows real models and real runs, and the
capture pass checks visible text boxes and horizontal overflow on every
screen: **0 overflow, 0 page error**. While reviewing the captures, the
**Measure on this PC** label was found painting outside its button in a narrow
model card column; the label now wraps inside the button in every theme.
- **Lint and tests.** `npm run lint` checks 274 script files and 12 JSON files
  (OK). **734 tests pass**, 15 more than 1.82.0.

## [1.82.0] — 2026-12-16

### Live tab resume, long context, model hash checks, list exports and chat polish

- **Reopening a tab during a generation follows the job live and can stop it.**
  In a real browser with Qwen2.5 0.5B, a second tab opened while the answer was
  streaming showed the growing text (501 → 815 characters in 1.8 s). Clicking
  Stop in that new tab froze the answer as **Arrêtée** (341 tokens, 50.4 tok/s,
  first token 235 ms), the server job became `cancelled`, and Send came back.
  The resume effect now handles `AbortError` like a normal send: it marks the
  partial answer `stopped` and saves it to the conversation. New tests in
  `chat-resume-stop.test.cjs` keep the resume, Stop and saved-state paths.
- **Long conversations stay complete at 16K context.** Qwen2.5 0.5B loaded on
  the CPU backend with `contextSize` 16384. A 69-message conversation of
  **8,098 estimated tokens** kept its very first message (hidden behind the
  initial 60-message window) behind **Load earlier messages**; the first click
  restored it, including the secret marker `TOURNESOL-4721`. The model read the
  whole thread and answered exactly `TOURNESOL-4721` in 10 tokens (27.8 tok/s,
  first token after a 103.9 s prefill, 104.3 s total). The header context gauge
  now uses the larger of the last request count and the live full-thread
  estimate, so it shows **50 % — 8,139 / 16,384 tokens** even after reopening.
- **Model page: full size and SHA-256, on-demand verification, deletion and
  resumable downloads.** Text model cards show the complete 64-character
  SHA-256 (wrapped, never truncated), the file size, a **Verify hash** button
  and its visible result. The new `POST /api/llm/verify-model` endpoint hashes
  the file again, records a baseline for an imported file and returns `409
  MODEL_CORRUPTED` when the bytes changed. Real checks: the endpoint matched
  the Qwen (`74a4da8c…a9db`) and SmolLM2 (`48ab3034…0201`) hashes; a test
  upload refused after a byte changed; the UI verify dialog and the UI delete
  of an imported 1.5 MB test model succeeded. A real throttled 6 MB download
  paused at 1,769,472 bytes, kept a 1,835,008-byte `.part`, resumed with a
  Range request from **byte 1,835,008**, finished at 100 %, verified SHA-256
  after download, and matched the source byte for byte.
- **Export any conversation from the list as Markdown or plain text.** The
  row menu now offers **Export Markdown** and **Export plain text**, without
  opening the conversation; the header export menu also offers plain text.
  Markdown and `.txt` exports include the model used and a per-answer stats
  line (`Completed`/`Stopped`, tokens, tok/s, first token, duration,
  truncated). A real export from the list wrote
  `Contexte-long-8000-jetons-2026-12-16.txt` (41,414 B) and `.md` (39,166 B)
  with the model and `Completed · 10 tokens · 27.76 tok/s · First token
  103912 ms · Duration 104.27 s` beside the last answer. Four new export tests
  cover both formats, filenames, stats and the list UI.
- **Copy, rename and a clear empty state.** Copying the last real answer put
  `TOURNESOL-4721` in the clipboard and switched the button to **Copied**.
  Renaming from the list changed the row to **Contexte long vérifié 1.82**.
  An empty conversation list now shows **Aucune conversation · Démarrez une
  nouvelle conversation pour la voir ici.** with a **Nouvelle conversation**
  button; verified in the browser.
- **Captures.** Seven new screenshots in `shots/`: `182-resume-live.png`,
  `182-long-context-start.png`, `182-long-context-answer.png`,
  `182-models-list.png`, `182-models.png`, `182-export-menu.png` and
  `182-empty-state.png`.
- **Lint and tests.** `npm run lint` checks 266 script files and 12 JSON files
  (OK). **719 tests pass**, 9 more than 1.81.0.

## [1.81.0] — 2026-12-16

### Real model proof, answers kept after tab close and hashed release binaries

- **Real end-to-end generation with downloaded GGUF models.** Downloaded
  **Qwen2.5 0.5B Instruct Q4_K_M** (491,400,032 bytes, SHA-256
  `74a4da8c9fdb…a9db`) and **SmolLM2 360M Instruct Q8_0** (386,404,992 bytes,
  SHA-256 `48ab3034d0dd…0201`) from Hugging Face and verified both files against
  the Hugging Face LFS hashes. The Qwen model loaded on the CPU backend in
  1.1 s. A real answer produced its first token after **191 ms**, wrote 180
  tokens in 2.96 s at **65.01 tok/s**, and saved the exact text with status
  `complete` in `app/chat-history`. A second real answer was stopped while
  streaming: the HTTP cancel returned in **80 ms**, the frozen partial (120
  characters, 23 tokens, status `stopped`, first token 94 ms) was on disk
  immediately, and its bytes did not change after 1.6 s while the model kept
  running.
- **Closing the tab keeps the answer and its state.** A real browser test
  closed the tab while Qwen was writing: the server finished the answer
  (1,024 tokens, 62.2 tok/s, first token 149 ms) and a new tab showed the full
  text with **Terminée**. A second test clicked Stop, closed the tab, and a new
  tab showed the frozen text with **Arrêtée**. A stopped server job is now also
  restored by the returning tab when it still has frozen text, with a new
  manager test for the lookup and the stopped state.
- **Chat Send and Stop buttons are clickable again.** The floating Jarvis
  button in the bottom-right corner covered the composer's action button and
  caught the click (the real browser test timed out on Stop). A desktop gutter
  inside the composer toolbar moves Send and Stop clear of it; the phone layout
  is unchanged. A layout test keeps the rule and the phone reset.
- **Missing captures taken with real models.** Ten screenshots in `shots/`:
  a real generation in progress with the live statistics line, and the compare
  dialog with real answers from Qwen2.5 0.5B and SmolLM2 360M showing duration,
  tokens, first-token time and rate, in **Liquid Glass** light and dark,
  **OriginOS** light and dark and **Material 3 Expressive** (1280×1000, French).
- **Short release notes with binary checksums.** The 1.81.0 GitHub release
  keeps a short summary and lists the SHA-256 of the Windows, Linux and both
  macOS binaries, copied from the published `SHA256SUMS.txt`. A test checks
  that the release workflow hashes every binary it publishes.
- **Lint and tests.** `npm run lint` checks 263 script files and 12 JSON files
  (OK). **710 tests pass**, 3 more than 1.80.0.

## [1.80.0] — 2026-12-15

### Faster feedback, a real Stop, separate browsers and side-by-side models

- **First-token time, speed and duration under every answer.** While a reply
  streams, the speed pill shows tokens per second, the first-token time and the
  elapsed time; the finished or stopped answer keeps the server's real
  first-token time and decode rate instead of replacing them with total time.
  Pure helpers in `generationMetrics.mjs` calculate and format the numbers, and
  three new tests cover live stats, finished stats and the visible labels.
- **Stop really stops, and the text already received is frozen on disk.**
  Cancelling a chat job now writes the partial conversation synchronously with
  status `stopped` before the cancel call returns, then aborts the upstream
  model request; later tokens or the model finishing cannot change the frozen
  copy. The browser sends Stop with `keepalive` so closing the tab does not lose
  it. A simulated slow stream stops in about 40 ms, well under one second, and
  the frozen file has the exact text, token count, first-token time and rate.
- **Two browsers, one server, no shared conversations.** Each browser receives
  its own HttpOnly `studio_profile` cookie. Switching profile in Settings moves
  only that browser; other browsers keep their profile, conversations,
  settings, exports, cleanup actions and chat jobs. A real two-browser test
  (separate browser contexts on one server) saved conversations as `alice` and
  `bob` at the same time: each browser listed only its own chat, its local
  mirror held only its own text, Bob could not export Alice's chat by id and
  Alice moving back to the default profile did not move Bob. Requests without
  the cookie keep the old server-wide profile API for scripts, tests and `curl`.
- **Compare two models side by side.** The compare dialog now labels each
  side's **Duration**, **tokens**, **First token** and rate, and **Keep this
  answer** stores the chosen model's token count and duration alongside the
  other side's numbers in the conversation. Existing comparison tests were
  extended with the labels, keep button and recorded counts.
- **Preview proxy unblocked for Settings cards.** Same-page requests from the
  hosted preview (`*.freebuff.site`) were rejected when the proxy rewrote `Host`
  and kept the preview `Origin`: `/api/backup/info` and settings saves returned
  403 and the automatic-backup card stayed hidden. The origin check now accepts
  `X-Forwarded-Host`, or an HTTPS preview origin on a loopback/private Host with
  `X-Forwarded-Proto: https`; foreign origins, look-alike suffixes and
  cross-site requests stay blocked. Verified in the preview browser: settings
  POST and `/api/backup/info` answer 200. Screenshots of the Settings backup
  card (automatic daily backup visible) were taken for Liquid Glass light/dark,
  OriginOS light/dark and Material 3 Expressive at 16 px and 24 px, with no
  horizontal overflow.
- **Lint and tests.** `npm run lint` checks 263 script files and 12 JSON files
  (OK). **707 tests pass**, 9 more than 1.79.0.

## [1.79.0] — 2026-12-15

### Three signature themes, complete Markdown export, shortcuts and daily backups

- **Three signature looks, thirteen themes in all.** The selector now names
  **Liquid Glass (Apple)**, **Liquid Glass Dark (Apple)**, **OriginOS (vivo)**,
  **OriginOS Dark (vivo)** and **Material 3 Expressive (Google)**. OriginOS
  (light and dark) was added with its own soft cards, rounder rows, gradient
  active pieces and translucent panels; Liquid Glass and Material 3 Expressive
  got complete stylesheet blocks (surfaces, cards, buttons, menus, navigation,
  focus and disabled states). The server accepts all 13 theme ids, so the choice
  is saved in `app/config/ui-settings.json` and applies everywhere after a
  restart. The font slider now keeps **24 px** instead of clamping at 22 px, and
  the large-text safeguards let headers, sidebar rows, theme cards, model tabs,
  buttons and descriptions wrap instead of overlapping. Checked in the running
  browser at **24 px in German** on `light-originos` (chat, Settings, Model
  Manager, 1280 px and 390 px): 0 overlaps, 0 clipped labels, 0 horizontal
  overflow; the contrast audit covers **403 pairs, 0 failure**. Three new layout
  tests keep those CSS rules in place.
- **Complete Markdown export from a clear button.** The Text Chat header now
  has a primary **Export Markdown** button (and `Ctrl/Cmd + E` still works).
  The `.md` file keeps the title, conversation date, model, every message with
  its own date, model, attachments, reasoning block, error and sources, and
  fenced code blocks byte-for-byte with their empty lines. The browser-side
  Markdown writer no longer collapses blank lines with a global regex. New tests
  cover blank lines inside code fences, message dates, attachments, sources,
  unsafe links and the translated header button.
- **Eleven useful shortcuts, all documented.** `Ctrl/Cmd + /` opens the
  shortcut sheet from any tab. The sheet, the Help guide and the README list the
  same keys: `Enter`, `Shift+Enter`, `Esc` (stops a running answer and keeps
  the text already written), `Ctrl/Cmd + K` (search), `Ctrl/Cmd + Shift + K`
  (command palette), `Ctrl/Cmd + N` / `Alt+N` (new chat), `Ctrl/Cmd + E` (export
  Markdown), `Ctrl/Cmd + B` (sidebar), `Ctrl/Cmd + Shift + L` (light/dark in
  the same family, e.g. OriginOS ↔ OriginOS Dark), `Ctrl/Cmd + J` (Jarvis) and
  `Ctrl/Cmd + /` (this list). All labels and descriptions are translated to
  French. Shortcut rows wrap on narrow screens. Tests press every combination
  and check the theme-family switch.
- **Daily backup kept three days, readable in Settings.** Each automatic
  backup already ran once a day; the Settings card now shows its date, its
  **real file size** and a **Restore** button with a confirmation, plus an
  accessible label. A new API test starts the real server with three days of
  backups, changes the live files, restores the middle day and checks that the
  conversations, plugins and `ui-settings.json` came back and that
  `/api/settings/ui` returns the restored theme. Other tests check the size,
  creation time and newest-first order, and that every kept archive contains
  the conversation and the settings.
- **Upgrading keeps settings and conversations.** A new test installs a bundle
  over an older studio and compares byte-for-byte the settings, plugins, chats,
  profile chats, backups, model weights and outputs, while new program files
  arrive. Real check with the published **v1.78.1** bundle: the new **1.79.0**
  bundle was staged and applied over it (297 program files copied); the SHA-256
  of `ui-settings.json`, `plugins.json` and two conversations stayed identical,
  the upgraded server returned those settings and both chats through its API,
  served the new service worker, and its first daily backup contained the
  settings and conversations.
- **Lint and tests.** A zero-dependency `npm run lint` checks every `.js`,
  `.cjs`, `.mjs` and JSON file (261 script files and 12 JSON files: OK).
  **698 tests pass**, 17 more than 1.78.1.

## [1.78.1] — 2026-12-14

### Every offered theme is kept

- The central settings file accepted only six old theme names, so **Liquid
  Glass Light** and **Material Expressive** stayed in the browser but were
  dropped from `app/config/ui-settings.json`. The accepted list now matches all
  eleven themes the selector offers, and the old names that no longer exist are gone.
- A new test reads the theme ids from `themes.js` and checks that every one
  passes the server sanitizer. **681 tests pass.**

## [1.78.0] — 2026-12-14

### Import, compare, choose a look and clean the history

- **A GGUF already on the disk can join the library.** Paste its full path;
  the studio checks that it exists, is readable, ends in `.gguf` and starts with
  the real `GGUF` header, then shows its size, the free space and the room a
  copy needs. **Copy** keeps an independent file; **Link** makes a hard link on
  the same disk, so the bytes are stored once. Duplicate names and a copy with
  too little free space are refused before writing. A real 2 MB import through
  the API copied the file, wrote its SHA-256 and reclaimed the exact size when
  deleted. Unit tests cover a real copy, a real hard link and a renamed file
  with no GGUF header.
- **The same prompt tests every text model.** The new bench in the Model
  Manager loads the models one after another and shows a table sorted by
  measured tokens/s, with the backend and the first-token delay. Failed models
  stay at the bottom with their error, and the model loaded before the run is
  restored at the end. Real test on the two installed Qwen2.5 0.5B models:
  q2_k **108.49 tokens/s**, first token **112 ms**; q4_k_m **89.94 tokens/s**,
  first token **123 ms**; whole run **2 seconds**.
- **Two polished light themes.** **Liquid Glass Light** now has a daylight
  gradient, translucent cards with a real blur and a bright glass edge.
  **Material Expressive** adds warm paper, violet, coral, larger rounded shapes
  and a gradient primary button. Both appear in the theme selector, and the
  chosen theme is kept in local storage and in the central settings file. The
  contrast test covers both and every pair reaches at least 4.5:1.
- **The history cleanup uses a chosen age.** Empty conversations and
  conversations older than **N days** are listed before deletion, with the
  total, the number of empty chats and the number of old chats in the
  confirmation. The age is remembered in the browser, and the deletion still
  has an undo.
- **680 tests pass**, with 10 new tests for cleanup counts, theme entries,
  import checks, copy/link and the batch bench.

## [1.77.0] — 2026-12-14

### A safer first start and clearer measurements

- **The first-launch check can install the first model.** It still reads the
  Node runtime, the free space and the text models already on the key. When no
  model is present, it now offers Qwen2.5 0.5B in one click. It shows the size
  needed and the free space, disables the button when 128 MB of headroom is
  missing, never offers a second model, and checks the key again when the
  transfer ends. Tested with unit cases for enough space, low space and an
  existing model; the real 491 MB transfer was not run here.
- **Local-only mode keeps the studio away from the network.** The listener is
  forced to `127.0.0.1`, a random 32-character token is printed in the console
  with its local link, and every request without that token gets a 401. The
  first token link sets an HttpOnly cookie. Phone access is turned off and the
  mode and token survive a restart. Real test: no-token page and API returned
  401, the token link returned 303 with the cookie, the health check returned
  200, another network interface refused the connection, and a restart printed
  the same token. The token never appears in an API response.
  Launch it from **Settings → Phone & Network Access**, or set
  `STUDIO_LOCAL_ONLY=1` for one start.
- **The model manager shows real dates and real recovered space.** Text, image
  and speech cards now carry the file date. A confirmed delete reports the
  deleted file size as the recovered space, next to the free-space before and
  after. The delete test checks that this value equals the file size.
- **The last measurements are visible.** **Settings → Central settings** now
  has a small table of the last 12 real speed records: model, backend, tokens/s
  and date. Chat answers and backend tests both feed it. Failed records and
  records without a speed are left out; a missing backend says `unknown`.
- **670 tests pass**, with 13 new tests for measurement history, first-launch
  download rules, inventory dates, deletion recovery, token checks and the
  local-only server.

## [1.76.0] — 2026-12-14

### Find, reuse and recover

- **Search reaches every saved message.** The chat header now has a visible
  search button in addition to Ctrl+K. The field searches all messages in the
  profile, ignores case and accents, shows the words around each match, and
  opens the conversation at that message. A real search for `hello` returned
  six conversations; the first result opened on message 6, visible in the
  window.
- **The prompt library can rename an entry.** Choosing a saved instruction
  fills its name, and **Rename** changes only the name and keeps its id and
  text. Duplicate names and empty names are refused. Save, apply, delete and
  JSON import/export still work.
- **A crashed text model is reloaded once.** If llama.cpp stops unexpectedly,
  the next chat request loads the last model again, retries exactly once, and
  says how long the reload took. A failed or repeated reload gives a clear
  message and keeps the partial answer. A manual unload is not treated as a
  crash. Real test: `kill -9` on the llama.cpp process, then one chat request;
  the notice said **reloaded automatically in 1 s**, and the answer finished
  with 3 tokens in 207 ms.
- **One central settings screen.** Models folder, export folder, language and
  theme are read and written in `app/config/ui-settings.json`. Relative folders
  follow the USB folder; absolute folders can use another disk. Changing the
  models folder unloads the old model so the new folder is used on the next
  load. A real save created `app/exports-test-176`, wrote it to the config file,
  and the same API reverted it to `app/exports`.
- **657 tests pass**, including 13 new tests for prompt renaming, search target
  windows, one-shot recovery, folder resolution and config persistence.

## [1.75.0] — 2026-12-14

### The GPU path is installed, not only described

- **The first model load tries the official Vulkan build.** On Windows and
  Linux, when a display GPU is present and no GPU build is installed, the
  studio downloads `llama.cpp b9668` from the official release, checks its
  pinned SHA-256 before extraction, probes `--list-devices`, then chooses the
  GPU backend only when it lists a device. A failure keeps the CPU path and
  records the reason. The same build is available from **Install & History →
  GPU engine (llama.cpp Vulkan)**. The two pinned hashes are
  `83e1671747f40ba2…` for Linux x64 and `76bc136cffe2d3…` for Windows x64.
- **The Linux GPU detector no longer mistakes a host bridge for a GPU.** It now
  reads the PCI display class (`0x03xxxx`), and a detected Vulkan build is tried
  before CPU instead of after it. This test VM has no display device,
  no `/dev/dri` and no Vulkan ICD, so the honest profile is **CPU with 0
  layers**. The installed Vulkan build starts with exit code 0 and prints
  `Available devices:` with an empty list, then generates 8 tokens in CPU
  fallback at **67.4 tok/s**. No GPU throughput is claimed or measured here.

### Two models, one question

- **A real side-by-side comparison.** The new dialog sends the same question to
  two downloaded GGUF models. It loads one model at a time, streams each
  answer, and shows tokens/s, time to first token and total duration. A clear
  notice says the generations were sequential. **Keep this answer** appends the
  question and the chosen answer, with its model and measurements, to the
  current conversation. A real run on this CPU: Qwen 0.5B Q2 answered in
  **380 ms** (TTFT **273 ms**, **92.7 tok/s**); Q4 answered in **327 ms** (TTFT
  **210 ms**, **88.1 tok/s**).

### Keyboard and exports

- **The advertised keys now match the actions.** Enter sends, Shift+Enter adds
  a line, Escape stops, Ctrl+K searches, Ctrl+N starts a new conversation and
  Ctrl+E exports Markdown. A **Shortcuts** entry in the sidebar menu opens the
  small sheet, also available from the command palette. One test presses each
  key against its own action.
- **Markdown exports carry a real header and never edit code.** The file starts
  with the title, date, model used, message count and export date; each message
  keeps its role label and model. Fenced code blocks are written exactly as
  stored, including empty lines. **Export → All conversations (folder .zip)**
  writes one `.md` per chat into a dated folder and downloads a ZIP of it. A
  real export wrote **70 files** and `unzip -t` reported no error; a test reads
  the file back and compares the full code block.
- **644 tests pass**, including 10 new tests for the GPU installer and backend
  order, simulated model comparison, every keyboard shortcut, and Markdown
  round-trip plus ZIP folder export.

## [1.74.0] — 2026-12-14

### A full context is explained, not silently cut

- **The token meter now compares the real conversation with the loaded window.**
  The composer shows `3 730 / 2 048 tokens`, built from the system prompt, the
  history, the attachment text and the draft. From 80 % it shows a visible
  warning and a **Summarize old messages** button; a message already too large
  keeps its red warning. The server also refuses a prompt over the window with
  HTTP 413 and the exact counts, so llama.cpp can no longer truncate a prompt
  in silence. Tests: a simulated 40-message conversation beyond the limit
  selects old messages, keeps the recent ones and returns a visible notice.
- **The summary is kept and the recent messages stay.** The loaded local model
  reads the old part in chunks that fit its own window, carries a rolling
  summary, and the interface stores one labelled **Context summary** message
  with the number of messages it replaced. A real test on this CPU with 20
  messages at a 2 048-token window summarized **15 messages**, kept **5 recent
  messages**, reduced the estimate from **3 730 to 1 727 tokens**, and the
  summary survived in `app/chat-history`. A 5 000-token job was refused before
  generation with code `CONTEXT_OVERFLOW`.
- **Hardware is chosen once at startup and shown.** The server probes the
  installed llama.cpp backends and the GPU, logs `[hardware] CPU — …` on this
  machine, and exposes `hardware` in `/api/llm/status` and `/api/llm/stats`.
  The Model Manager shows **CPU/GPU**, offloaded layers and the reason. No
  usable GPU backend is installed here, so the real path is **CPU with 0
  layers**, reported without error. A real 0.5B Q4 generation measured
  **63.73 tokens/s** (9 tokens in 379 ms, 33 prompt tokens). GPU throughput
  could not be measured because only the CPU llama.cpp backend is installed.
- **Known SHA-256 values come from Hugging Face before the first byte.** The
  server reads `x-linked-etag` and `x-linked-size` on the `/resolve/` redirect;
  it deliberately ignores the CDN `etag`, which is not the LFS SHA-256. The
  three recommended files were checked against Hugging Face and their known
  hashes confirmed. A corrupt or truncated file is deleted after verification,
  and the disk preflight returns HTTP 507 before creating a `.part` file.
  Tests: healthy accepted, truncated refused by size, wrong SHA refused, and a
  10 TB request blocked before download.
- **French is the default, and the choice is remembered.** A fresh install
  starts in French; an explicit choice is stored in the browser and in
  `app/config/ui-settings.json`. The new context controls, hardware labels,
  download statuses and SHA/size/disk errors use the same `tr()` catalog. Tests
  switch labels and errors between French and English and read the language
  back after a module restart.
- **634 tests pass**, including 19 new tests for the context window, hardware
  fallback, Hugging Face headers, download safety and language persistence.

## [1.73.0] — 2026-12-14

### Measured speed, a 3B model, and no lost words after a crash

- **Each model shows an average, not one isolated run.** Every completed local
  answer records tokens per second and time to the first token. The Model
  Manager shows the average over the last 8 runs, the sample count, measured
  RAM and a short history, newest first. Old benchmarks that never measured a
  first token still count for speed but show *Not measured yet* instead of a
  false zero. Tests: two known runs at 10 and 20 tokens/s with 500 and 300 ms
  first-token times average to **15 tokens/s and 400 ms**; the history ignores
  other models and other machines and stops at 8; a finished chat job reports
  its first-token delay and speed once.
- **A 3B model answered on this CPU-only 8 GB machine.**
  `qwen2.5-3b-instruct-q4_k_m.gguf` (2,104,932,768 bytes, SHA-256
  `626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d`)
  loaded in **7.94 s**, used **3.3 GB** RSS, and two real answers averaged
  **16.31 tokens/s** with a **731 ms** average first token. The long answer
  reached 120 tokens in 8.12 s at 16.48 tokens/s; a 27-token answer reached
  16.15 tokens/s with a 627 ms first token.
- **A hard stop loses nothing that already arrived.** The server and its model
  process were killed with `kill -9` during a real stream. The partial writer
  had saved **205 characters**. After restart the log said *Marked 1 interrupted
  conversation(s)*, the message kept the text and `interrupted` status, and the
  phone UI showed **Interrupted here** with an enabled **Continue** button.
  Continue started a real stream again at 17.1 tokens/s. Saved conversations,
  tags, network access and the model cache were already written with a flush
  and rename; this test now covers the in-flight answer too.
- **Remembered devices can be forgotten without changing the code.** A
  host-only `POST /api/network/forget-devices` rotates the session secret, so
  every HttpOnly cookie stops working while the 6-digit code stays the same.
  The LAN test refuses a wrong code (401), accepts the right code
  (303 + cookie), accepts the same cookie without asking again, makes the old
  cookie fail after *Forget all devices*, accepts a fresh login, and still
  refuses remote host-only actions. The setting stays off by default and the
  listening address is unchanged.
- **615 tests pass**, including four new model-metric tests and the extended
  real LAN session test.

## [1.72.0] — 2026-12-14

### A phone shell, installable, with a 1,000-message chat

- **The phone layout is a real app shell.** Under 820 px the sidebar becomes
  an off-canvas drawer with a menu button, a 44 px close button, a tap-to-close
  scrim, and it closes when a tab is chosen. Primary buttons, chat actions and
  the composer controls reach 44 px. The composer follows `visualViewport`, so
  the send button stays above the keyboard; at a 400 px visible height the
  secondary chat header folds away and the composer ends at the viewport edge.
  Checked at 390×844 and 360×740 in light and dark: no horizontal overflow,
  no zoom, no clipped input.
- **Install it like an app.** A complete manifest (name, 192/512/maskable
  icons, colors, standalone, scope), a service worker that keeps the built
  interface shell for offline loading, and a discreet install strip driven by
  `beforeinstallprompt`. The strip stays hidden in standalone mode, after
  install and after *Not now*; every `/api/` call bypasses the cache, so the
  local server remains the source of truth. Tests load the built app with the
  network off, check the cached shell, and show that no API response is cached.
- **Long conversations render only their visible window.** A saved 1,000
  message conversation opens with its newest 60 messages (940 hidden), starts
  at the bottom, and loads 40 older messages on demand while keeping the
  reading position. Opening it took **1.03 s** in the browser, with 60 message
  rows in the DOM. A late answer keeps the view at the bottom.
- **A slow stream is proved, not assumed.** The job manager test feeds chunks
  at 40 ms spacing and observes each one before the next: `Bon` then
  `Bonjour`, then completion. **Stop** keeps the received `Half` after cancel.
  The answer path still polls the server job at 600 ms and paints on the next
  animation frame.

## [1.71.0] — 2026-12-14

### A real model answers, tags sort the chats

- **A downloaded model generated real text.** The app downloaded
  `qwen2.5-0.5b-instruct-q2_k.gguf` (415,182,688 bytes) through its own model
  download route, loaded it, and answered *Dis bonjour en une phrase.* with
  *Bonjour!* at 96 tokens/s on CPU. The same session produced a partial answer,
  kept it after **Stop**, and accepted a new message. The report has the hashes,
  the timings and the screenshots.
- **Instructions are proved to reach the model.** The conversation field
  *Instructions* was set to *Réponds uniquement par le mot BANANE.*, the same
  model answered exactly `BANANE`, and the prompt came back after a server
  restart and in the JSON export. A unit test now builds the request and checks
  that the conversation text is the one system message sent.
- **Tags sort the conversations.** A conversation menu opens a tag editor:
  several tags per conversation, existing tags suggested, at most 8 tags of 32
  characters. A filter row shows every tag with its count and narrows active,
  archived and searched rows. Tags stay in the browser store, the app folder
  and the JSON export. Tests: clean/unique/capped tags, multi-tag filter and
  counts, a real server restart that keeps tags, and the export carrying them.

## [1.70.0] — 2026-12-14

### Own your model library, from the browser

- **Import a `.gguf` from the browser.** *Import a file* writes the model into
  `models/` (the same `app/llm-models/` folder the studio loads from) and hashes
  it with SHA-256 while it copies. Too large for the key: the message names the
  needed size and the free size, and no partial file stays. Same bytes under a
  new name: refused as a duplicate, with the existing name. Test: a real 2 MB
  upload, byte-for-byte compare, stored sidecar hash, then a second upload under
  another name answered 409 `DUPLICATE_MODEL` with no `.part` left. A declared
  10 TB upload is refused 507 with the needed and free sizes, and no file is created.
- **The list proves what is on the key.** Each owned model shows its name, size,
  SHA-256, date added, and the conversations that use it. Delete asks for
  confirmation; a model used by a conversation gets a second, explicit warning.
  The server also refuses it with 409 `MODEL_IN_USE` unless the request forces
  it. Test: a saved conversation blocks the delete, force deletes the file and
  its sidecar, and the fresh disk reading shows the bytes freed.
- **Switch models from the chat header.** The picker unloads the current model,
  loads the chosen one, and shows *Loading…* then *Ready*. The choice is saved in
  the conversation, so its next answer names the new model; its temperature and
  top P stay as they were. Test: two fake models, switch from A to B, and the
  next answer snapshot carries B.
- **Three generation presets.** *Creative* (1.15 / 0.98), *Balanced* (0.70 /
  0.95) and *Precise* (0.25 / 0.50) each show their values before the click and
  set temperature and top P together. A manual slider change clears the active
  mark. Test: apply each preset, check both values and the mark, then move one
  slider and check that no preset is active.
- **Model Manager, glass pass.** A library header shows the number of models,
  their total size and how many have a SHA-256 record; model cards and the import
  drop zone get the translucent, teal-lit surface. Screenshots before and after
  are in `shots/`.

## [1.69.0] — 2026-12-14

### Take the answer back, and keep working when the server stops

- **Generation settings per conversation.** The settings panel now has
  temperature, **top P** and maximum reply length, each with a short help line.
  All three are saved with the conversation on the key and travel in the JSON
  export. Test: save a conversation with 1.25 / 0.35 / 640, stop the server,
  start it on the same folder, read the values back and parse the exported JSON.
- **Regenerate keeps every answer.** Regenerate now stores the previous answer
  in the message before starting a new sample. A second regenerate keeps both,
  with the model and parameters used for each. The visible answer is always the
  newest. Test: two regenerations in a row give a third visible answer and two
  older entries; the mocks check content, model and settings.
- **Compare two answers side by side.** The older versions open a two-column
  dialog: each side shows its text, model, temperature, top P, token cap and used
  tokens. **Keep this one** makes that version visible and keeps the others in
  the history. Same test keeps the oldest version and checks the remaining two.
- **Server outage banner.** A permanent health watch shows *The local server is
  unreachable* with a countdown, retries after 2, 4, 8, 16 then every 30 seconds,
  and removes the banner when `/api/health` answers again. Workspaces stay
  mounted, so the draft in the composer is not lost. Tests cover the delay
  sequence and a real server cut and restart on the same folder; the banner was
  also checked in the browser.
- **Accessibility.** Every control keeps a 2 px focus ring, icon-only chat buttons
  now have spoken labels (new conversation, send, stop, statistics), and the
  contrast audit runs inside `npm test`: it reads every theme from App.css and
  requires at least 4.5:1 for text and secondary buttons, in light and in dark.
- `npm test`: **596 passed, 0 failed** (6 new tests). Frontend build: success.

Captures: `shots/answer-compare-1.69.png`, `shots/settings-top-p-1.69.png`,
`shots/server-offline-1.69.png`, `shots/focus-visible-1.69.png`.

## [1.68.0] — 2026-12-13

### See the engine, steer the download, stop cleanly

- **Real download progress, pause and resume.** The model download reports the
  bytes received against the announced size, the speed and the time left. Pause
  keeps the partial file and resume sends `Range: bytes=<partial size>-`, so the
  transfer continues at the exact byte it stopped at. Cancel deletes the partial
  file. At the end the size and, when the server publishes one, the SHA-256 are
  checked. Test: a local server sends a 3 MB file slowly (32 KB every 15 ms); the
  test pauses past 20 %, resumes, and compares the final file byte for byte with
  the source, then cancels another run and checks that neither the model nor the
  `.part` file remains.
- **The engine is always visible.** A permanent chip in the top bar says *No
  model loaded*, *Model loading*, *Ready*, *Generating* or *Engine error*, with
  the model name. While a generation runs, a **Stop** button appears and sends the
  existing stop signal: the text already produced stays in the bubble. The state
  is built on the server (`buildEngineState`) and served with `/api/llm/status`,
  so every window shows the same truth. Tests cover the five states and a real
  server answering the shape; `chat-stop.test.cjs` already proves that Stop cuts
  the stream in under a second and keeps the partial answer.
- **Conversation statistics.** A **Stats** button in the chat header opens a
  glass panel with the number of messages, the approximate token count, the total
  generation time and the model used. The JSON export carries the same
  `stats` object. Test: a three-message conversation gives 3 messages, 7 tokens
  (35 characters ÷ 4, rounded up), 2.5 s and its model name in the panel helper
  and in the exported JSON.
- **Keyboard shortcuts and a Help page.** `Ctrl+K` opens and focuses the search
  from any tab, `Ctrl+Enter` sends, `Escape` stops a generation, `Ctrl+N` (or
  `Alt+N` when the browser keeps it) starts a new conversation. The Help page
  lists them, and the shortcut list is the same module the app handles, so the
  two cannot drift apart. Test: four synthetic events each call their own action
  and nothing else.
- **Model Manager gets the glass pass.** Floating glass title card with a
  gradient title, a pill tab bar, softer cards, an inset progress track with a
  gradient fill. Scoped to the Model Manager workspace. Captures:
  `shots/models-before-1.68.png` and `shots/models-after-1.68.png`.
- `npm test`: **590 passed, 0 failed** (5 new tests). Frontend build: success.

The Windows and macOS executables are built by CI but were **not executed** on
those systems here. The Linux executable is started from the release and answers
`/api/version` with `1.68.0`.

## [1.67.0] — 2026-12-13

### Find, keep and copy what you wrote

- **Search every message, not only the titles.** The conversations panel now
  asks the server, which reads every saved conversation of the profile. Case and
  accents are ignored (`CAFE` finds `café`). Each result shows the words around
  the match, the conversation name and its date. A click opens the conversation
  and scrolls to that message with a short highlight. A test saves three real
  conversations with one rare word in two of them: the endpoint returns exactly
  two results, not the third, with the right message index and snippet.
- **Export a conversation.** The header menu keeps Markdown and JSON. The server
  builds both files, writes them in `app/exports/` (never overwriting an older
  export) and returns the same bytes for the browser download. Markdown keeps
  the title, the date, the role of each message and the code fences exactly. A
  test saves a conversation, exports it, reads the file on disk and checks the
  order of the roles and the code block, then parses the JSON copy.
- **Copy a code block in one click.** Every code block in an answer has a
  **Copy** button. It copies the exact text (spaces, blank lines, quotes) and
  turns into **Copied** for a moment. Two tests prove the exact payload on the
  modern clipboard and on the old `execCommand` fallback.
- **Rename, pin and archive.** Each conversation now has a single menu with
  Rename, Pin/Unpin, Archive/Unarchive and Delete. Pinned conversations stay at
  the top. Archived conversations move to a collapsed **Archived** section and
  keep their messages. The flags are saved with the conversation; a test renames,
  pins and archives one, restarts the server on the same key, and reads the same
  values back with the pinned conversation first.
- **Settings gets the glass pass.** Floating glass title card with a gradient
  title, expressive section chips, softer cards and tonal fields, scoped to the
  Settings workspace. Captures: `shots/settings-before-1.67.png` and
  `shots/settings-after-1.67.png`.
- `npm test`: **585 passed, 0 failed** (8 new tests). Frontend build: success.

The Windows and macOS executables are built by CI but were **not executed** on
this Linux machine. A physical unplug and the browser download prompt were not
tested here.

## [1.66.0] — 2026-12-13

### A stick that survives an unplug, shows its space, and opens only once

- **A save cut in the middle no longer damages a conversation.** Every chat is
  now written to a temporary file, flushed with `fsync`, then renamed over the
  old one; the rename is atomic on NTFS, exFAT and ext4. The previous version
  stays in `<file>.bak`. At every start the studio checks the conversation
  folder: a damaged file is restored from the backup or from the temporary file
  a crash left behind, and an unreadable file is moved to `chat-history/corrupt/`
  with its original bytes, then named in Settings. One bad file no longer hides
  the other conversations. Tests: a half-written JSON, a file with no backup, a
  save cut between flush and rename, and a real server start that repairs one
  conversation, keeps the unreadable one aside and still lists the healthy one.
- **Free space is visible, and a model that cannot fit is refused.** Settings has
  a new **Storage on this key** card: free and total space, a used bar, the size
  of the chat, model and output folders, and the health of the saved
  conversations. Below 2 GB the card warns; below 512 MB it says the key is
  almost full. `GET /api/storage` serves the same numbers. The download
  preflight already compared the file size with `statfs`; a test now proves on a
  real server that a 1 PB model gets HTTP 507, `INSUFFICIENT_DISK_SPACE`, the
  bytes needed, the bytes left, and no file or `.part` on disk.
- **Two copies on one stick: the second one stops.** `app/.studio.lock` holds
  the pid, the machine name, the version, the URL and a 15-second heartbeat. A
  second process on the same root prints who holds the key and exits with code
  2, so it cannot overwrite the first copy's chats. A lock from a killed process
  is taken over at once on the same machine; a lock from another machine is
  respected while its heartbeat is fresh, then taken over. Tests start two real
  processes and two real servers on one root; a clean stop releases the lock and
  the next start works.
- **Windows launchers now use CRLF.** `studio.cmd` and `windows.bat` were saved
  with LF only, which cmd.exe tolerates for simple lines but not reliably for
  labels and `goto`. Both are CRLF now, and `.gitattributes` pins the endings.
  The POSIX `studio` launcher is executed in the test suite (`version`, `where`,
  `help`). The Linux executable is built and started here; Windows and macOS
  binaries are built but **not executed** on this Linux machine.
- **The executable really reads free space.** The packaged Linux binary
  revealed a real bug: pkg 5.8.1 embeds Node 18.5, which has no `fs.statfs`,
  so `/api/storage` answered "unknown" and the download preflight was skipped.
  `disk-space.cjs` now falls back to `df -Pk` on Linux/macOS and to
  `DriveInfo` through PowerShell on Windows, with a 5-second cache. The install
  report and the USB migration use the same helper. The Linux executable was
  rebuilt and started here: its `/api/storage` returns real numbers.
- **macOS binaries are signed ad-hoc.** pkg on Linux produces unsigned Mach-O
  files, and macOS kills an unsigned arm64 binary at launch. A GitHub macOS
  runner was tried first and GitHub cancelled that job at once for this
  repository, so the release job stays on Ubuntu and uses `ldid` (pinned by URL
  and SHA-256) before pkg writes the two Mach-O files. The workflow checks both
  signatures with `ldid -e` after the build. A final job writes one
  `SHA256SUMS.txt` for all five downloads. The local bundle also no longer
  includes `shots/` or a local `tools/ffmpeg/` download, so a build on a
  development machine matches the CI bundle.
- **The conversation sidebar gets the liquid glass pass.** It is now a floating
  translucent rail with a blurred, saturated background, a light inner edge and
  a soft halo (Apple Liquid Glass), a gradient active pill with a small state
  dot (Material 3 Expressive) and rounder, calmer rows (OriginOS). The navigation
  scrolls, so Settings and Help stay reachable on a short screen, and the host
  panel sits in its own glass card. Captures: `shots/sidebar-before-1.66.png`,
  `shots/sidebar-after-1.66.png`, with detailed crops and
  `shots/storage-1.66.png`.

### Checks

- `npm test`: **577 passed, 0 failed** (15 new: 4 atomic store, 5 studio lock,
  3 storage API, 3 compatibility).
- `npm run build` in `app/frontend`: success.

## [1.65.0] — 2026-12-13

### A profile selector, two real sticks, and a restore button

- **Switch profiles from Settings, without a restart.** The new **Profiles &
  users** section lists the shared default profile and every profile folder,
  with its conversation, text-model and image-model counts. It can create a
  profile, rename one (its folder moves with it) and delete one after a
  confirmation that names it. **Use this profile** stops the running text and
  image models, moves every path to the chosen folder and reloads the page. The
  browser's old chat/settings mirror is dropped before the reload, and the
  `pagehide` writer stands down, so one user's chat cannot land in the next
  profile.
- **Proof on the running app.** Alice was created, selected and set to French
  through the interface; a conversation was saved. Bob was then selected: the
  page came back in English with an empty chat list. Back on Alice, the French
  interface and her conversation were both present, Bob's conversation was not,
  and neither chat appeared in the other profile's `localStorage` mirror.
  Captures: `shots/profile-selector-1.65.png`,
  `shots/profile-selector-alice-active-1.65.png`.
- **Two different roots, like two USB keys.** A new test starts two servers on
  two temporary roots on the same machine, gives each root its own model and
  conversation, then walks every file of root B and checks that no byte of root
  A's secret or model name appears there (and the reverse). New test in
  `scripts/tests/profiles.test.cjs`; the older one-root Alice/Bob test still
  passes.
- **Restore one of the three daily backups.** Each automatic backup now has a
  **Restore** button in Settings, with a confirmation that names the day. The
  server accepts only the exact `ai-studio-auto-YYYY-MM-DD.tar.gz` name inside
  `app/backups/auto/`, stops running chat jobs, and puts the archived settings
  and conversations back. A test changes a conversation after the backup, calls
  the restore, and gets the original text back with the later text gone.
  Captures: `shots/backup-auto-restore-1.65.png`,
  `shots/backup-restore-confirm-1.65.png`.
- Existing behaviour was rechecked: stop under one second, closed-tab recovery,
  message editing and model deletion tests still pass.

### Checks

- `npm test`: **562 passed, 0 failed** (4 new tests: profile CRUD, two real
  roots, runtime profile switch, automatic-backup restore).
- `npm run build` in `app/frontend`: success.

## [1.64.0] — 2026-12-13

### Two users on one stick, a stop that stops, and a stable test browser

- **The test browser no longer closes on Appearance.** Expanding **Apparence &
  Thèmes** killed the headless Chromium with `FATAL
  SkFontMgr_FontConfigInterface` because the machine had no font configuration.
  The test browser now loads fontconfig and DejaVu fonts from a local folder.
  All **10 themes** were clicked one by one and captured on the running app:
  Light Default, Nord Light, Sakura Blossom, Dark Default, Dracula Classic,
  Cyberpunk Neon, Emerald Forest, OLED Pitch Black, Liquid Glass and Liquid
  Glass Light. Each screenshot shows the new background and accent colour.
  Proof: `shots/appearance-panel-1.64.png` and `shots/theme-*-1.64.png`.
- **Stop cuts the model in under one second.** The Stop button now tells the
  job manager at once and the upstream llama.cpp request is destroyed without
  waiting for a 250 ms poll. Measured on a real 0.5B generation: **45 ms** from
  click to the **Stopped** message in the page, and **46 ms** to the server job
  status `cancelled`. The partial answer stayed at **211 characters** and did not
  grow during the next 1.5 seconds. New test:
  `scripts/tests/chat-stop.test.cjs`. Proof: `shots/stop-button-1.64.png`.
- **Two users, one USB key, nothing shared.** `studio serve --profile alice`
  keeps chats, settings, text models and image models in
  `app/profiles/alice/`; another profile uses its own folder. A real two-server
  test with `alice` and `bob` on the same root proved that Bob sees **0**
  conversations, **0** models and **no** settings from Alice, and the reverse.
  New test: `scripts/tests/profiles.test.cjs`; module:
  `scripts/server/profiles.cjs`.
- **A daily backup that rotates itself.** The studio writes one settings + chat
  backup per day to `app/backups/auto/`, keeps the newest **three** and deletes
  the older ones. A five-day test with a fixed clock left exactly the files for
  days 3, 4 and 5, and every kept archive contained the conversation. New test:
  `scripts/tests/auto-backup.test.cjs`; module:
  `scripts/server/auto-backup.cjs`. The Settings screen shows the automatic
  backups: `shots/screen-backup-auto-1.64.png`.
- **Captured screens that had no picture.** The real running app now has
  screenshots for Text to Speech, Gallery, Terminal, AI Agents, Studio Agent,
  Code Agent, Music Studio, Speech Transcriber, Coach Studio, Control Center,
  Model Manager, Server, Install & History, Plugins and Backup settings:
  `shots/screen-*-1.64.png`.
- Existing behaviour was rechecked: closed-tab recovery, message editing and
  model deletion tests still pass.

### Checks

- `npm test`: **558 passed, 0 failed** (6 new tests: profile names, two profiles
  end to end, daily backup rotation, profile backup, stop latency, same-day
  backup deduplication).
- `npm run build` in `app/frontend`: success.

## [1.63.0] — 2026-12-13

### A studio that survives a closed tab, a new computer and an offline file

- **A closed tab no longer loses the answer.** A real generation was started in
  a chat tab, then the tab and its browser were closed after **2 characters**
  (`"1,"`). The server job finished on its own: status `done`, **69
  characters**, **69 tokens**, ending at **20**. A new browser opened the same
  conversation and showed **one** assistant message of **69 characters**,
  `1, 2, …, 20`, with no duplicate. A follow-up question then produced a second
  completed job, **`The boat was red.`**, status `done`, 5 tokens, saved by the
  server. Conversation `chat_1797161711349`; proof:
  `shots/tab-closed-recovered-1.63.png`.
- **First launch on an unknown computer.** A new screen runs an installation
  check before anything else and shows Node, portable folder, free disk space,
  detected models, and the exact next command when something is missing. With
  `/api/install-check` reporting `node.ok = false`, the screen showed **Node:
  Not found**, **25.4 GB free**, **2 models**, and the command `bash linux.sh`.
  It opens once per profile and stays available from **Install & History**.
  Proof: `shots/first-launch-node-missing-en-1.63.png`,
  `shots/first-launch-node-missing-fr-1.63.png`.
- **Readable export, fully offline.** The Export menu writes Markdown and one
  standalone HTML page. The HTML has no `<script>`, no `<link>`, no external
  image, font or stylesheet. The studio font is embedded as a data URL, so the
  page still shows its text on a machine with no installed font. A real export
  of a 4-message conversation weighed **47,631 bytes**; opened from `file://`
  with the browser set offline, it showed both questions and both answers,
  including `The boat was red.` Proof: `shots/html-offline-1.63.png`;
  `shots/export-163.html`, `shots/export-163.md`.
- **French and English, remembered after a restart.** A language selector now
  sits at the top of Settings, before the collapsed sections. Choosing
  **Français** changed the navigation and every screen immediately, survived a
  reload, and survived a **server restart**: a fresh browser profile with no
  local language opened in French (`html lang="fr"`). The Help guide is now
  monolingual in the chosen language instead of showing both columns. Tests:
  `scripts/tests/i18n.test.cjs` and the browser pass in
  `shots/language-fr-after-restart-1.63.png`, `shots/guide-fr-1.63.png`,
  `shots/guide-en-1.63.png`.
- `npm test`: **552 passed, 0 failed**.

## [1.62.0] — 2026-12-13

### A conversation that survives a stop, an edit, a deletion and a small screen

- **A cut answer says so and can continue.** During a real 400-word story the
  server was killed with `SIGKILL` after **220 characters** were written. The
  periodic checkpoint had saved the partial text. On restart the message
  became **Interrompu ici**, with the last full sentence kept, and **Continuer**
  produced one assistant message ending at **314 characters**, status
  `complete`. Proof: `shots/interrupted-1.62.png`, `shots/continued-1.62.png`.
- **Editing keeps the old answer.** A message asking for a 400-word story was
  changed to a 30-word cat story. The new answer arrived (17 tokens) and the
  old wording plus its full answer stayed in **1 ancienne version**. One click
  on **Restaurer** put the old answer back; the file then held **2 versions**
  (old and new) and one assistant answer. Proof: `shots/edit-history-1.62.png`,
  `shots/edit-restored-1.62.png`.
- **Deleting a model shows the real space.** A 120 MB test model was deleted
  from Model Manager after a confirmation that named **120.0 MB**. The file was
  gone, free space moved from **25.3 GB to 25.4 GB**, and two bars showed the
  state before and after with **Espace libéré : 120.0 MB**. The figures come
  from `statfs` around the `unlink`, not from a guess. Proof:
  `shots/model-delete-space-1.62.png`.
- **360 px and the keyboard.** At **360 px** the page width equaled the window
  width (**scrollWidth 360**, no horizontal scroll). Enter opened the guided
  model picker, Shift+Enter inserted a new line, and Escape closed both the
  conversation panel and the guided picker. Proof: `shots/mobile-chat-1.62.png`,
  `shots/mobile-guided-1.62.png`.

### Checks

- `npm test`: **536 pass, 0 fail** (8 new tests: interruption files, partial
  checkpoint, continuation merge, cut-sentence rule, edit history, restore,
  disk totals, report version).
- `npm run build` in `app/frontend`: success.

## [1.61.0] — 2026-12-13

### First model: a guided shelf, a real check, a memory warning, a clean history

- **Guided model shelf.** Sending a first message with no model loaded now opens
  three cards instead of doing nothing. The disk size comes from the real file
  (`468.6 MB` for Qwen2.5 0.5B, `1.0 GB` for 1.5B), memory need is model + 25 %
  with a 2/4 GB floor, and speed is shown only from a recorded benchmark: two
  real CPU measurements gave **56.4 tokens/s** (0.5B) and **22.9 tokens/s**
  (1.5B). SmolLM2, not downloaded, shows **1006.7 MB to download** and no speed.
  Proof: `shots/guided-models-1.61.png`.
- **Installation check writes a dated report.** The Server screen now calls
  `POST /api/install-check/report`, which adds the text-engine port probe and
  writes `app/reports/installation-2026-12-13_10-00-29.txt`. The file contains
  the version, folder, platform, **25.4 GB free**, the two models, `[OK]` lines
  and `Port 10086 is free.` Proof: the report file and the Server screen.
- **Low memory warning with two steps.** A simulated 4.0 GB need against 1.0 GB
  free produced the French dialog **Mémoire insuffisante** before any generation,
  with exactly two instructions: close other apps or pick the 0.5B model; lower
  the context to 2048 tokens. The unit test feeds simulated memory and checks the
  two lines. Proof: `shots/memory-warning-1.61.png`.
- **Clean up with undo.** The Conversations panel gets **Nettoyer**. The
  confirmation states the number (tested with `1 conversation sera supprimée`),
  deletion moves files to `app/cleanup-trash/<token>/`, and **Annuler** brings
  them back. The real test deleted `chat_hist_b.json`, confirmed it missing, then
  undo restored it with the exact SHA-256 `fa415faa…`. Proof:
  `shots/cleanup-confirm-1.61.png`, `shots/cleanup-deleted-1.61.png`,
  `shots/cleanup-restored-1.61.png`.

### Checks

- `npm test`: **528 pass, 0 fail** (14 new tests: 3 guided models, 4 memory
  preflight, 4 cleanup, 3 installation report/port).
- `npm run build` in `app/frontend`: success.

## [1.60.0] — 2026-12-13

### Everyday use: one-file backup, a durable history, resume and first steps

- **One file holds the whole studio.** Settings > Backup now offers
  **Everything for a new copy**: conversations, settings, interface preferences
  and the model list (model weights stay out). A real click in the browser
  produced `ai-studio-backup-everything-2026-12-13_09-33-56.tar.gz`
  (12,906 bytes, 53 files, 9 models listed). The same Settings screen restored
  it on a copy at `/tmp/studio-copy`: **53 file(s) restored** and 5 interface
  settings applied. All **42/42** conversation files had the same SHA-256 on
  both sides; the combined digest was `11eb6ef5…` before and after. The
  restored settings file was byte-identical to its archive entry
  (`ada14aa0…`): theme dark, language fr, font 18, dismissed guide. Proof:
  `shots/backup-settings-1.60.png`, `shots/backup-restored-copy-1.60.png`,
  `shots/backup-everything-1.60.tar.gz`.
- **History actions survive a server restart.** In the real conversation
  panel, a message-only search (`tomates cerises`) returned one row. A title
  was renamed to **Jardin d'ete**, pinned, and another conversation was deleted
  after the confirmation dialog. After a server restart the file
  `chat_ui_jardin.json` still had `title: "Jardin d'ete"` and `pinned: true`
  and came first; `chat_ui_courses.json` was gone and the UI no longer listed
  it. The panel rows now inherit the studio font instead of an unavailable
  system Arial, so titles and search passages are visible on a machine with no
  desktop fonts. Proof: `shots/history-pin-1.60.png`.
- **A closed tab does not lose the answer.** A 400-word story request was
  generating on the server (**227 characters** already written) when the
  browser tab was really closed. The detached job kept going for **10.0 s**
  after the close and finished at **1,939 characters**. A new browser, opened
  on the same studio, searched for `lighthouse`, opened the conversation and
  showed the whole answer: **1,939 characters, exactly equal to the server
  text**. Proof: `shots/tab-restore-1.60.png`.
- **First steps, five lines, once.** The card showed in French with exactly
  **5 lines**, a **Ne plus afficher** button, model and chat shortcuts. The
  click saved `firstStepsDismissed: true` on the server; after a server restart
  the card count was **0**. Its buttons now sit above the power button instead
  of under it. Proof: `shots/first-steps-1.60.png`.

### Checks

- `npm test`: **514/514** pass, including a new test that an unchanged settings
  save keeps the file bytes and `savedAt` (so a restored copy keeps the archive
  SHA).
- Frontend build: pass.
- Not tested: Windows and macOS for real, a physical USB stick, or a second
  physical PC. The browser runs used headless Chromium on Linux; the copy lived
  at `/tmp/studio-copy` on the same machine.

## [1.59.0] — 2026-12-13

### A first run that explains itself, and a chat that lasts

- **First launch with no model now shows three steps.** The empty Text Chat
  opens on **Choose a model → Load the model → Write your first message**. With
  no `.gguf` on the stick it offers three downloads, each with its size and an
  estimate at a stated reference speed of 8 MB/s. The real test moved every
  model out of `app/llm-models`, reloaded the app, downloaded Qwen2.5 0.5B
  (491,400,032 bytes) from the screen, and saw the list refresh to the loaded
  model with no error. Proof: `shots/onboarding-empty-1.59.png`,
  `shots/onboarding-download-1.59.png`, `shots/onboarding-loaded-1.59.png`.
- **A 30-message session without a reload.** Qwen2.5 0.5B on the CPU backend
  answered **30/30** messages in one conversation (60 saved messages, no
  truncation). Browser JS heap went from **44,125,335 to 45,082,815 bytes**
  (**+957,480 bytes**, about +0.9 MiB). Server RSS went from **140,904 to
  142,032 KB**; llama.cpp RSS went from **785,176 to 787,356 KB**. The page's
  two-frame UI latency stayed at **20.6 ms → 32.9 ms** (max 33.4 ms). Sending
  and seeing the reply took **923 ms on average** (772–1,251 ms); the model
  itself reported **235 ms average** (141–335 ms). Proof:
  `shots/session-30-1.59.json`, `shots/session-30-1.59.png`.
- **A 5,000-character message and a long answer were not cut.** The sent text
  was exactly **5,000 characters**; the saved user message was 5,000, and the
  answer was **3,658 characters / 57 lines**, **799 tokens in 27.62 s**, with
  `finishReason: stop` and `truncated: false`. The chat scrolled from the first
  message to the last (`scrollHeight 8,069`, `clientHeight 333`). Copying both
  messages produced the full text: after normalising the browser's CRLF line
  endings, the SHA-256 of each copied message matched the message on disk
  (`0e03ec…` and `55bc01…`). Proof: `shots/long-message-1.59.json`,
  `shots/long-message-bottom-1.59.png`.
- **Three failures now say what to do.** A missing model returns HTTP **404**
  `MODEL_NOT_FOUND` (“Open Model Manager, download it again, or choose another
  model”); a missing text backend returns HTTP **503** `TEXT_BACKEND_MISSING`
  (“Open Install & History > Local engines and install the Text backend”); a
  10 GB download with 2.3 GB free returns HTTP **507**
  `INSUFFICIENT_DISK_SPACE` (“Delete unused models in Model Manager, choose a
  smaller model, or free space”). The three messages came from the real server;
  4 unit tests cover the same cases. Proof: `shots/errors-1.59.log`,
  `scripts/tests/user-errors.test.cjs`.
- **The chat header wraps on a narrow screen.** At 360 px the model selector,
  **Load Model**, context gauge and export controls now use two rows instead of
  covering each other. Measured boxes: model picker 101 px, Load Model 104 px,
  both inside the 334 px header with no overlap. Proof:
  `shots/long-message-bottom-1.59.png`.

### Checks

- `npm test`: **502/502** pass, including 9 new download-estimate and
  actionable-error tests.
- Frontend build: pass.
- Not tested: Windows and macOS launched for real, a physical second PC, or a
  real FAT32/exFAT USB stick. The 30-message and long-message runs used Linux,
  the CPU backend and the copied folder `/tmp/Mes outils/Clé USB/Studio IA`.

## [1.58.0] — 2026-12-13

### Real portable-folder use

- **A full copy runs away from the project folder.** The complete studio
  (4,677,978,153 bytes including models, backends and conversations) was copied
  to `/tmp/Mes outils/Clé USB/Studio IA`. The copied launcher reported that
  data folder, version 1.58.0, and the copied llama.cpp backend. It loaded
  Qwen2.5 0.5B from `app/llm-models` and answered a real message with
  **ACCENT158**. The new conversation lived in the copied `app/chat-history`
  and was absent from the source folder. The copy listed 30 saved
  conversations. Proof: `shots/portable-copy-1.58.log`,
  `shots/portable-accent-conversation-1.58.json`,
  `shots/portable-ui-1.58.png`.
- **Spaces and accents work on Linux.** The tested path contains two spaces
  (`Mes outils`, `Clé USB`) and the accent `é` in `Clé`. Startup, model load,
  chat and conversation save all passed from that path. Windows paths are
  covered by a `path.win32` unit test with backslashes, spaces and accents; it
  does not claim a Windows run. macOS arm64 backend selection is tested in the
  same file. Proof: `scripts/tests/portable-paths.test.cjs`.
- **Cold-start documentation with exact size.** `docs/PORTABLE.md` lists what
  to put on the key, what stays on the key, what stays on the PC, the cold-start
  commands, the tested 4.4 GiB size and the folder breakdown. Proof:
  `docs/PORTABLE.md`.
- **Verify installation.** **Server → Verify installation** now shows a clear
  READY / NEEDS ATTENTION report for the program, interface build, llama.cpp
  backend, text models, free space, write access in the studio, models and
  conversations folders, and saved conversations. The real copied folder
  returned READY with 2 models, 2.8 GB free and 30 conversations. Unit tests
  cover a ready folder, a missing backend/model and low free space. Proof:
  `shots/install-check-1.58.png`, `shots/install-check-1.58.log`,
  `scripts/tests/install-check.test.cjs`.

### Checks

- `npm test`: **493/493** pass, including 6 new portable-path and
  installation-check tests.
- Frontend build: pass.
- Not tested: Windows launched for real, macOS launched for real, a physical
  second PC, or a real USB stick. Linux used a copied folder on the same
  machine.

## [1.57.0] — 2026-12-13

### Practical daily use

- **Search inside conversations, with the passage shown.** The conversation
  field already matched message text; it now shows the matching line and
  highlights the exact word. In the real browser 27 conversations were present.
  Three new chats were sent (Zanzibar7, a red apple orchard, a blue bicycle).
  `Ctrl+K` opened the search with focus in the field. The query `Zanzibar7`
  returned exactly **1 row**, the Zanzibar chat, with the passage
  “Remember the code word **Zanzibar7** for this chat” highlighted. The other two
  new chats did not match. Proof: `shots/conversation-search-1.57.log`,
  `shots/conversation-search-1.57.png`.
- **Keyboard shortcuts, also listed in Help.** Enter sent a real message to the
  0.5B model. Shift+Enter kept `Line one\nLine two` in the composer. Ctrl+K
  opened conversation search in Text Chat, not the command palette. Escape
  stopped a real generation: the Stop button was visible before, then the chat
  showed **“Stopped • 1 tokens”**. The Help guide lists all four shortcuts in
  French and English. Proof: `shots/keyboard-shortcuts-1.57.log`,
  `shots/keyboard-shortcuts-1.57.png`, `shots/help-shortcuts-1.57.png`.
- **Each text model has a measured card.** The card shows file size, measured
  process RAM, measured generation speed and backend. **Measure on this PC**
  loads the model, runs a real 64-token llama.cpp completion at 2K context, and
  restores the model that was loaded before. On this machine (AMD Ryzen 7
  3800X, 4 visible cores, CPU backend):
  - Qwen2.5 0.5B, 468.6 MB: **575.2 MiB RAM**, **80.79 tokens/s** on the final
    warm run (repeated warm runs: 84.97 and 80.79; first cold run: 51.93).
  - Qwen2.5 1.5B, 1.0 GB: **1,758.7 MiB RAM**, **21.19 tokens/s** (earlier run:
    22.02).
  The 0.5B model was still loaded after measuring the 1.5B model. Proof:
  `shots/model-speed-1.57.log`, `shots/model-cards-1.57.png`.
- **Markdown and JSON export re-read from the real files.** The Zanzibar
  conversation was exported through the UI. The Markdown file is **184 bytes**,
  with `## User` and `## Assistant` headings. The JSON file is **991 bytes**,
  format `uncensored-ai-studio.chat`, version 2, with both messages. Both files
  were parsed again from disk. Proof: `shots/conversation-export-1.57.md`,
  `shots/conversation-export-1.57.json`,
  `shots/conversation-export-1.57.readback.log`.

### Checks

- `npm test`: **487/487** pass, including 5 new conversation-search tests.
- Frontend build: pass.
- Not tested: Windows, macOS, a physical phone. All measurements come from this
  Linux CPU machine.

## [1.56.0] — 2026-12-13

### Added for daily USB use

- **Resume survives a dead server.** A real 469 MB Qwen2.5 0.5B download was
  started from Hugging Face, then the studio process was killed with SIGKILL
  after **9,303,180 bytes** reached disk. The partial file was **9,385,100
  bytes** once the process exited. A new studio process downloaded only the
  missing bytes: the progress reported `resumedFrom: 9,385,100`, the log said
  “Resuming … at 9.0 MB”, and the final file was **491,400,032 bytes** with the
  exact SHA-256 `74a4da8c…a9db`. The checksum check passed and the `.part` file
  was removed. Proof: `shots/download-resume-1.56.log`.
- **A USB key can disappear while the studio runs.** Moving `app/llm-models`
  away while the 0.5B model was loaded now returns HTTP **503** with
  `MODELS_FOLDER_MISSING` for the model list, a model start and a download. The
  loaded model stays ready, and a visible warning explains that the USB key may
  be unplugged and that conversations are safe. Conversations are stored in
  `app/chat-history`, not in the models folder. On restore, the warning clears,
  the model list returns without a reload, and the saved test conversation is
  still listed. Proof: `shots/proof-usb-unplugged-1.56.png`,
  `shots/proof-usb-restored-1.56.png`,
  `shots/proof-usb-conversation-1.56.png`,
  `shots/usb-unplugged-1.56.log`.
- **Disk space is checked before the download.** The check now uses the target
  filesystem, not the project folder, counts an existing `.part` file, and keeps
  64 MB of headroom. A real `/dev/shm` volume was limited to **300 MB free**,
  then a 1.2 GB request returned HTTP **507** before any file was written:
  “Not enough disk space for too-big.gguf: 1.2 GB needed, but only 300.0 MB is
  free. Free at least 1.3 GB (file plus 64.0 MB headroom).” The same check
  covers the single downloader and the parallel batch. Proof:
  `shots/disk-space-1.56.log`.
- **Startup timings measured.** From process spawn to HTTP ready: **83 ms**.
  From browser navigation to a visible, usable page with a cold cache: **1,227
  ms**. Total launch-to-page: **about 1.31 s**. Loading the Qwen2.5 0.5B model on
  CPU: **1.592 s**. Both are under 3 s, so no delay needs an explanation. Proof:
  `shots/startup-1.56.log`.

### Checks

- `npm test`: **482/482** pass, including 8 new tests for disk preflight, a
  refused request with no partial file, and USB-folder loss/recovery.
- Frontend build: pass.
- Not tested: a physical USB unplug on another PC, a Windows run, or a network
  cable cut. The folder was really moved and restored, the process was really
  killed, and the file came from Hugging Face over the network.

## [1.55.0] — 2026-12-13

### Fixed and added

- **q4_0 KV cache is disabled.** It made Qwen2.5 1.5B return unreadable text
  while q8_0 and f16 answered normally. The option is removed from Settings and
  the server now refuses q4_0 for every caller, including saved settings and
  internal fallback profiles. It loads q8_0 instead and returns a visible
  notice: “The q4_0 KV cache is disabled because it can produce unreadable
  text. The model uses q8_0 instead.” A real `/api/llm/start` request with both
  cache fields set to q4_0 returned `cacheTypeK: q8_0`, `cacheTypeV: q8_0` and
  that notice. Settings now shows only Q8_0 and F16, with the reason.
- **Message actions.** Copy writes the answer to the clipboard and shows
  “Copied”. Edit loads a sent user message back into the composer and warns that
  later messages will be removed. Regenerate reruns the last answer with a fresh
  seed, so a fixed seed does not repeat the same text. In the real UI, copying
  returned “Hello! It's nice to meet you too!”; editing “Say hello…” into “Say
  goodbye…” replaced both rows and answered “Goodbye, with love and farewell.”;
  regenerate changed a random-number answer from **92** to **999**.
  Captures: `shots/proof-copy-1.55.png`,
  `shots/proof-edit-banner-1.55.png`,
  `shots/proof-edit-result-1.55.png`, `shots/proof-regenerate-1.55.png`.
- **Live generation status and a working Stop.** A bar above the composer shows
  elapsed time and tokens while the model thinks or writes, with its own Stop
  button. During a real 400-word story request it showed “Writing · 1.9 s · 50
  tokens”, then Stop left the partial text with “Stopped · 74 tokens”. The
  llama.cpp slot reported `is_processing: false` after the stop. Captures:
  `shots/proof-live-indicator-1.55.png`, `shots/proof-stop-1.55.png`.
- **SHA-256 checked at model load.** Downloads now write a `.sha256.json`
  sidecar. Every load hashes the file and compares it with that checksum before
  the current model is unloaded. Imported models get a checksum on their first
  load and are checked on every later load. A deliberately damaged
  2,052-byte `.gguf` returned HTTP 409 with `code: MODEL_CORRUPTED` and:
  “The model file broken-test.gguf is damaged: its SHA-256 does not match the
  checksum saved for it. Download it again from Model Manager.”
  The chat shows a dialog with **Open Model Manager**. The loaded model stays
  active if the user chooses Later. Capture:
  `shots/proof-corrupt-model-1.55.png`.

### Checks

- `npm test`: **474/474**, including 12 new tests for q4_0 refusal, message
  action plans, checksum sidecars and a changed file at load.
- Frontend build: pass.
- Not tested: a real corrupt 1.5B download end to end, or a physical second
  device. The 1.5B q4_0 failure was reproduced on this machine; the fix is
  enforced before the backend starts.

## [1.54.0] — 2026-12-13

### Added and verified

- **First-run guide in the tool.** A beginner sees a bilingual page (French and
  English) with four steps: plug in the USB drive, launch the studio, download
  a model, write a question. The page opens once per browser profile and stays
  available from the new **Aide / Help** link in the sidebar. The proof was
  taken on the real interface: `shots/guide-first-launch-1.54.png`. The Help
  link was clicked after closing the guide, and reopened it
  (`shots/guide-help-link-1.54.png`).
- **Windows executable checked under Wine.** The v1.54.0 x64 executable is a
  PE32+ console binary for x86-64. Wine 12.0 started it on Linux; the server
  answered `/api/version` with version 1.54.0 and `platform: win32`, and served
  the web UI HTML. The Windows interface and model loading were not tested.
  Log: `shots/wine-windows-1.54.log`.
- **Five question types on Qwen2.5 1.5B Instruct**, one real run each, with the
  app's normal q8_0 KV cache and flash attention. Summary, 1,338 ms, 20 tokens:
  “Le chat dort sur le canapé dans un salon chaud avec la fenêtre ouverte.”
  Translation, 510 ms, 9 tokens: “The key USB is on the table.” Calculation,
  374 ms, 4 tokens: “391”. Short code, 2,603 ms, 65 tokens: a working
  `def square(number): return number * number`. Trap question, 1,442 ms, 24
  tokens: “Moïse a emmené dans l'arche 42 animaux de chaque espèce.” The trap
  answer is wrong (the ark belongs to Noah), so the model fails that type. The
  full record and per-request timings are in
  `shots/qwen15-five-questions.json`.
- **`docs/VERIFIER.md`.** Eight steps a user can do on a PC, each with the
  expected result: download, checksum, launch, guide, model download, chat,
  long instruction and library export/import.
- **README platform status.** It now says plainly that Windows was only started
  under Wine, that macOS was not run at all, and that Linux is the only tested
  platform.

### Checks

- `npm test`: **462/462**. Frontend build: pass.
- Not tested: the Windows interface under Wine, model loading on Windows, any
  macOS binary, real Windows hardware, and a quality benchmark for the 1.5B
  model. The five questions are a breakage check, not a score.

## [1.53.0] — 2026-12-13

### Added and verified

- **Provider error simulation without a commercial key.** A local test server
  now returns the exact error bodies used by OpenAI, Groq and Mistral for a bad
  key (401) and a rate limit (429), plus a cut stream and an empty stream. All
  12 cases pass: the message is clear, the key never appears in it, and a cut
  answer keeps the text already received. The real interface was also checked:
  “The API key was refused (HTTP 401)…”, “The provider is limiting requests
  (HTTP 429)…”, and a cut stream shows “Partial from a cut stream” plus “The
  connection stopped while the model was answering. The text above is kept.”
- **Real 1.5B generation.** Qwen2.5 1.5B Instruct was loaded and selected in a
  conversation. On the same question and instruction as the 0.5B, it answered
  **“My name is Nova.”** in **6 tokens / 341 ms**. The 0.5B answered the same
  thing in **6 tokens / 405 ms**. These times are single observations, not a
  benchmark.
- **Instruction near the limit.** A **7,990-character** instruction was applied,
  saved, reloaded and read back at exactly 7,990 characters from both the
  textarea and the server conversation JSON. At **8,000 / 8,000** the panel
  shows: “Limit reached: extra characters are not kept.”
- **Two tabs on one conversation.** A settings change in a second tab shows a
  clear warning in the first tab. The first tab's next change is not written:
  the saved settings stayed those of the other tab. “Use other tab” loaded the
  other values. No silent last-write-wins.
- **Instruction-library JSON exchange.** **Export** writes a portable JSON file;
  **Import** reads and merges it. A real 1,449-byte file with 7 instructions was
  imported into a fresh browser profile that had only the 4 defaults. It added
  the 3 custom instructions, skipped existing names, and kept all 7 after a
  reload.
- 14 new tests: 12 provider cases and 2 library export/import cases.

### Checks

- `npm test`: **462/462**. Frontend build and portable bundle: pass.
- No commercial API key was available. The OpenAI, Groq and Mistral simulations
  use their documented response shapes; no real vendor request was made.
- Still not tested: a physical second device (the library exchange used two
  isolated browser profiles on this machine), more provider error types, and
  real generation with models other than the two Qwen files above.

## [1.52.0] — 2026-12-13

### Added

- **A system-instruction field for each conversation.** The collapsed
  “Instructions & settings” panel holds a prompt that is saved with the
  conversation in the browser and in the app folder. It is empty by default;
  when empty the general prompt or the assistant default is used.
- **A reusable instruction library.** Four examples are ready on a fresh
  install: *Répondre en français*, *Expliquer simplement*, *Relire du code* and
  *Résumer un document*. You can name and save the current instruction, apply a
  saved one, update it by reusing its name, and delete it. The library survives
  a reload.
- **Advanced settings saved per conversation:** temperature (0–2), maximum
  reply length (16–8,192 tokens) and local model choice. Defaults are **0.7**,
  **1,024 tokens** and the current local model. A **Reset to defaults** button
  restores them.
- **The settings follow the provider.** Local chat sends the instruction,
  temperature, reply limit and uses the chosen local model. OpenAI-compatible
  chat sends the instruction, temperature and reply limit; the local model
  choice is disabled in the panel with a clear note. The server stores the
  settings and the client never sends the local model name to an API provider.
- **Chat settings are kept on disk.** `sanitizeChatConversationForStorage`
  clamps the prompt to 8,000 characters, temperature to 0–2 and reply length to
  16–8,192 tokens before writing the conversation JSON.
- 13 new tests: settings defaults/clamps/prompt priority/store round trip,
  prompt-library examples/create/update/delete/persistence, and cloud request
  fields (normal and streaming) without a local model field.

### Verified

- `npm test`: **448/448**. Frontend build: passes.
- Real local model Qwen2.5 0.5B Instruct. Without an instruction, “What is your
  name?” answered: “This question doesn't have a single answer, but should be
  answered based on context.” With the instruction “Your name is Nova. When
  asked your name, answer only Nova.” the same question answered **“My name is
  Nova.”** (6 tokens, 223 ms).
- The instruction was saved as **Nom : Nova**, then applied from the library to
  a second conversation. That conversation also answered **“My name is Nova.”**
  (6 tokens, 102 ms).
- Advanced settings on that second conversation: temperature **1.3**, maximum
  **256 tokens**, local model **qwen2.5-1.5b-instruct-q4_k_m.gguf**. After a
  page reload the panel showed the same four values; the server conversation
  JSON also contained them. **Reset to defaults** restored an empty prompt,
  0.7 and 1,024 tokens.
- API path, using a local OpenAI-compatible fake provider and a test key:
  connection test passed; the answer was **“CLOUD-NOVA | system=Your name is
  Nova. Answer only Nova. | temp=1.3 | max=256”**. The provider request body
  contained `max_tokens: 256` and `temperature: 1.3`, and did **not** contain
  `localModel` or `chatSettings`.

### Not tested

- A real commercial API vendor. The API path was tested against a local
  OpenAI-compatible server only.
- Generation while the selected local model is 1.5B: the choice and the reload
  are verified, but the real answers above used Qwen2.5 0.5B.
- A system prompt near the 8,000-character cap (the clamp is unit-tested).
- Several tabs editing the same conversation at the same time.
- Prompt library sync between devices: it is stored in this browser's
  localStorage.

## [1.51.0] — 2026-12-13

### Added

- **“Joindre” / Attach in Text Chat.** Add text and code files (`.txt`, `.md`,
  `.json`, `.csv`, `.py`, `.js`, `.c`, `.sh`, and many more) or PDF files to a
  message. The interface shows the limits: **5 files per message, 10 MB per
  file, 25 MB total**.
- **Readable, labelled file context.** Each text file is sent inside a
  `BEGIN ATTACHED FILE` block with its name, MIME type, size, page count when
  relevant, and truncation state. A file longer than **40,000 characters** is
  cut at a clean line/word boundary and marked **truncated** in the interface.
  The combined attachment context is capped at **100,000 characters**.
- **Local PDF text extraction.** `POST /api/llm/extract-pdf` reads the PDF on
  this machine, inflates Flate streams, applies ToUnicode maps and returns the
  text and page count. No third-party PDF service is used. Encrypted PDFs and
  image-only/scanned PDFs return a clear message instead of empty context.
- **Pre-send token estimate and context warning.** The composer shows an
  approximate message/total token count against the loaded model context. A
  red warning appears when the draft, files, system prompt and conversation
  exceed the model limit.
- **Attachment names in saved conversations.** Saved user messages keep only
  `{name, type, mime, sizeBytes, truncated, pages}` metadata. The conversation
  shows file chips with names, sizes, pages and the truncated flag; file bodies
  are not displayed or written to the chat store.
- 14 new tests: PDF parsing (plain, Flate, ToUnicode, text-matrix tables,
  image-only, encrypted, invalid) and attachment limits, truncation, labelled
  context, metadata without bodies, and token estimates.

### Verified

- `npm test`: **435/435**. Frontend build: passes.
- Real text file (128 B) attached to Qwen2.5 0.5B Instruct: question “What is
  the launch code in the attached file?” answered exactly **ORANGE-27**
  (6 tokens, 0.97 s).
- Real one-page PDF generated by Chromium (41.5 KB) attached to the same local
  model: question about the supplier and delivery date answered “Northwind
  Robotics delivers a QX-441. The delivery date is 18 April 2026.” (27 tokens,
  1.64 s). The chip showed `atlas-fact-sheet.pdf · 41.5 KB · 1p`.
- A 67.5 KB text file was cut at 40,000 characters, showed **truncated**, and
  raised the warning: “This message needs about 10,039 tokens, but the loaded
  model accepts 4,096.”
- An image-only PDF produced: “This PDF has no extractable text. It may be a
  scan or an image-only PDF.”
- Reloaded the saved text-file conversation: the chip `atlas-notes.md · 128 B`
  and the answer were still visible. The local chat store contained the
  attachment metadata but no body text.

### Not tested

- Password-protected PDFs from real-world generators (the encrypted-PDF path is
  covered by a synthetic test only).
- PDFs with unusual CID fonts, vertical writing, or malformed xref tables.
- Attaching documents while a vision model is loaded (text/PDF path does not
  need vision; images still require a matching mmproj).

## [1.50.0] — 2026-12-13

### Added

- **A Start here list of 3 small local models.** Model Manager → Text Models
  now starts its library with Qwen2.5 0.5B Instruct Q4_K_M (491 MB), Qwen2.5
  1.5B Instruct Q4_K_M (1.12 GB) and SmolLM2 1.7B Instruct Q4_K_M (1.06 GB).
  Each card shows the exact byte size and SHA-256 before download.
- **Size and SHA-256 checks after every recommended download.** The server
  compares the finished file with the expected byte count and SHA-256. A
  mismatch deletes the bad file and reports an error; a file is never offered
  for loading after a failed check.
- **A real Test local model button.** It sends one short generation to the
  loaded llama.cpp model and shows the reply, total response time, generated
  tokens and tokens per second from llama.cpp timings.
- **A persistent Retry action after a failed download.** The error card keeps
  the filename and the reason (network, disk, HTTP or verification) and a Retry
  button starts the same request again. An interrupted transfer resumes from
  the byte it reached.
- 4 verification tests: exact size and SHA-256 pass, a changed file fails with
  `SHA256_MISMATCH`, and a truncated file fails with `SIZE_MISMATCH`.

### Changed

- Model downloads stay in `app/llm-models/` on the app folder / USB key. The
  browser is not used for weights, and a restart reuses the file without a new
  download.
- The initial text collection is split into the 3 small starter models and a
  separate “Larger text models” group, so the first choice is small.

### Verified

- `npm test`: **421/421**. Frontend build: passes.
- Real download of the smallest model: Qwen2.5 0.5B Instruct Q4_K_M,
  **491,400,032 bytes**. The transfer was killed at **84.0 MB**, the server was
  restarted, and the next attempt resumed at 84.0 MB. The final SHA-256 was
  `74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db`,
  exactly the catalog hash.
- Browser download of Qwen2.5 1.5B Instruct: progress showed 11% at 109.1 MB/s,
  the finished file was **1,117,320,736 bytes**, and the UI showed
  “Download verified” with the expected SHA-256.
- Real local generation on Linux CPU: “2 + 2 equals 4.”, **169 ms**, 9 tokens,
  **61.4 tokens/s**. A Text Chat question also produced a real local answer
  (51 tokens, 1.11 s).
- After a server stop and start, the model file was still present with the same
  SHA-256, the UI listed it, and Load started the model again without a
  download.
- Failure UI: a refused connection showed “Download failed”, the reason, and a
  Retry button.

### Not verified

- A full disk. The preflight space check is in place, but no real full volume
  was used.
- A corrupted file from the network. The SHA mismatch path is unit-tested; the
  live download was correct.
- The SmolLM2 1.7B file was listed and hashed from the Hugging Face metadata but
  was not downloaded in this pass. The 1.5B file was downloaded through the UI.
- Windows and macOS generation, GPU/Metal acceleration, and very long chats.

## [1.49.0] — 2026-12-13

### Added

- **Conversations survive a reload and a closed tab.** A versioned local store
  (`studio.chat.store`, version 2) keeps every chat in the browser. The app
  folder copy is still written by the server. The active conversation is
  restored on the next start.
- **A conversation drawer in Text Chat.** New conversation, search, rename,
  delete, and open an older chat. It becomes a full-width sheet on a phone, so
  the off-canvas sidebar is not needed. The drawer shows the limit and the
  saved count.
- **Markdown and JSON export.** The Export menu downloads the active
  conversation as `.md` or as a versioned `.json` file. The JSON contains the
  format, the version, the export time and every message.
- **A clear limit and a clear-all action.** The newest 100 conversations are
  kept in the browser and in the app folder. Clear all asks for confirmation.
- 10 local-store tests: round trip, limit, upsert/rename/delete, migration from
  the old `chat_conversations` key, migration from a version 1 store, corrupt
  data, image stripping, active-chat restore, quota fallback, JSON export.

### Changed

- A reload no longer opens an empty chat. The active conversation comes back
  during the first render, before the server answers.
- If the browser copy is newer than the app folder copy, it is sent back to the
  server after load. Old conversations beyond the 100 limit are pruned.
- Deleting a conversation now asks for confirmation.
- `POST /api/llm/clear-conversations` clears the app folder copy. The app
  folder keeps the newest 100 chats.
- README describes persistence, the drawer, export and the limit.

### Verified

- `npm test`: **417/417**.
- Frontend build: passes.
- Browser reload: a chat with 4 messages showed the same 4 messages before and
  after `page.reload()`. The store had version 2, 1 conversation, 4 messages;
  the active id was `chat_1797119711793` before and after.
- Migration in the browser: an old `chat_conversations` array became version 2,
  the legacy key was removed, the conversation “Legacy notes” appeared, and the
  app folder received it.
- Rename: “Notes client” was saved through the drawer.
- Delete: the confirmation named the chat; afterwards the list had 1 chat and
  both the local store and `/api/llm/conversations` had 1.
- Export: Markdown (240 bytes) and JSON (795 bytes) downloaded from the
  browser. The JSON had `format: uncensored-ai-studio.chat`, `version: 2`, and 2
  messages.
- Clear all: the confirmation was shown; afterwards the list had 0 chats, the
  store had `conversations: []`, the active key was `__none__`, and the app
  folder had 0 conversations.
- Phone 360 × 740: the drawer was 360 px wide, had no horizontal overflow, and
  the floating assistant button did not cover it.
- Limit: a 120-chat store keeps the newest 100 (test).

### Not verified

- A real phone or tablet.
- A browser with localStorage disabled or in private mode.
- A real 5 MB quota with real long chats. The quota fallback keeps the newest
  chats instead of failing (test only).
- 100 real conversations; the limit was tested with synthetic chats.

## [1.48.0] — 2026-12-13

### Added

- **Cloud replies arrive as the model writes them.** The server reads the
  provider's Server-Sent Events and forwards each text piece to the browser.
  The chat shows the pieces as they arrive, with a blinking caret.
- **Stop works during a cloud answer.** The button cancels the browser request
  and the upstream provider request. Text already received stays on screen and
  the answer is marked **Stopped**.
- 7 streaming tests: several deltas, one-block fallback, 401 before the stream,
  provider error mid-stream, network cut mid-stream, empty stream, and abort
  with the provider connection closed.

### Changed

- A provider that ignores `stream: true` and returns one JSON block is still
  accepted. The reply appears as one piece, exactly as before.
- An error during the stream keeps the partial text and shows the reason under
  it: network cut, provider error, refused key, or empty answer. The partial
  answer is saved with the conversation.
- `scripts/server/cloud-chat.cjs` has `streamChat()`; `POST /api/cloud/chat`
  answers in SSE. `stream: false` still returns JSON.
- README describes the streaming reply and Stop.

### Verified

- `npm test`: **407/407**.
- Frontend build: passes.
- Server with a local fake provider that sends a chunk every 200 ms: the SSE
  events arrived at 200 ms intervals (`.106`, `.306`, `.507`, `.711`).
- Browser, same fake provider: the answer was empty at 0.98 s, showed
  “Bonjour depuis” at 1.33 s with the blinking caret, and was complete at
  2.21 s.
- Browser, Stop during a slow stream: the bubble showed “part1”, then
  “Stopped · 2 tokens”; after 3 s it still showed “part1” and the caret was
  gone. The fake provider log shows `CLIENT_ABORTED` and `CLOSED_EARLY`; the
  20-piece stream stopped before the end.
- Browser, provider that returns one JSON block: “This reply came in one
  block.” appeared in full, with no caret.
- Browser, provider error after one piece: “Partial answer.” stayed, with the
  exact provider message under it and **Incomplete**.

### Not verified

- Streaming with a real OpenAI, OpenRouter, Groq or Mistral key.
- A real phone. The streaming path uses the same HTTP page; it was not opened
  on a physical phone.
- A real GGUF model (the workspace has no weights). Local streaming is
  unchanged.

## [1.47.0] — 2026-12-13

### Added

- **A real first-run screen in Text Chat.** A fresh stick opens the chat, not an
  empty box. When no model is ready, a three-step panel explains the path and
  gives every step a button: choose a local model or an API key, test the
  connection, send the first message.
- **OpenAI-compatible API chat.** The panel accepts OpenAI, OpenRouter, Groq,
  Mistral, or any custom `/v1` server. The key stays in the browser tab
  (`sessionStorage`) and goes only to the URL the user typed.
- **Connection test for both paths.** A local test sends a very short prompt to
  llama.cpp. The API test sends one to the provider and reports the real reply.
  Errors are plain: a refused key (401), a wrong URL or model (404), a server
  that refuses the connection, a timeout, or an answer that is not an API
  response.
- `scripts/server/cloud-chat.cjs` and 10 tests (success, usage, 401, 404, HTML
  answer, empty answer, timeout, refused connection, URL rules, normalization).

### Changed

- A fresh profile lands on **Text Chat**; the setup wizard no longer opens by
  itself. It stays available in **Control Center** and `Ctrl/Cmd+K` for hardware
  suggestions and permissions.
- The top bar says **Cloud API** for a cloud model instead of “Model Loaded
  (Text)”, and cloud replies are labelled **Cloud AI**.
- README, TUTORIAL and CONTROL describe the first-chat path.

### Fixed

- An empty chat with no model was a dead end: it said “choose a GGUF” with no
  download link, no test and no error details. The start panel replaces it.

### Verified

- `npm test`: 400/400.
- Frontend build: passes.
- Contrast audit: 310/310.
- Browser (desktop 1280 × 900 and phone 360 × 710): fresh profile opens Text
  Chat, no wizard, three steps and all buttons; “Open Model Manager” and “Keys
  and settings” navigate; the panel returns.
- Browser with a local mock OpenAI server: a refused port and a bad key each
  show their exact message; a good key shows “Connected” and the reply sample;
  “Send my first message” returns the mock answer and the panel disappears.

### Not verified

- A real GGUF model load and local test: the workspace has no model weights.
- A real OpenAI/OpenRouter/Groq/Mistral key, and a real phone.
- Streaming from a cloud provider. Cloud replies arrive as one block.

## [1.46.0] — 2026-12-12

### Security

- **The studio now listens on `127.0.0.1` only.** Before this release every
  network interface was reachable without a password, and the terminal API was
  open to the local network. Phone and tablet access is now opt-in in
  **Settings → Phone & Network Access** and protected by a 6-digit code.
- **Directory traversal fixed.** A crafted path such as
  `/../config/studio-prefs.json` could read `app/config` (API keys, Telegram
  token, chat history) without authentication. Static paths are now resolved
  under `app/dist` and rejected when they escape it.
- **Remote sessions are limited.** A phone can chat and generate, but cannot
  open a terminal; run agents, plugins or the desktop; export a backup; install
  an update; change network or server settings; read the access code; migrate
  the drive; or use the USB/product tools. These endpoints answer only on the
  host.
- **Sessions and code.** The code is shown only on the host. Sessions are
  HMAC-signed, `HttpOnly`, `SameSite=Lax` cookies valid for 30 days. Eight wrong
  codes from one address in five minutes are refused. **New code** rotates the
  secret and signs out every device.
- **Origin checks and no CORS wildcard.** Requests from another website are
  rejected (`Origin`, `Sec-Fetch-Site`, host check). CORS `*` headers were
  removed. `STUDIO_ALLOWED_ORIGINS` supports a reverse proxy.
- **Security headers on every response:** Content Security Policy,
  `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, and a microphone-only Permissions Policy.
- **No third-party font request.** Outfit is bundled as local WOFF2 files, so
  the UI no longer waits for Google Fonts and no IP leaves the machine.
- Config files are written with mode `0600` where the filesystem supports it.

### Added

- Settings → **Phone & Network Access**: on/off, Wi-Fi URL, access code, **New
  code**, and a short list of what stays on the host.
- A no-JavaScript lock page at `/lan` for remote devices.
- [docs/SECURITY.md](docs/SECURITY.md): local threat model, remote limits, known
  limits, and the reporting path.
- `scripts/tests/network-security.test.cjs` (9 unit tests) and
  `scripts/tests/lan-security.test.cjs` (1 end-to-end test with a real server,
  code login, blocked remote endpoints and traversal check).

### Changed

- The startup banner prints `Network: off` unless phone access is on.
- Static assets get gzip and `Cache-Control: immutable` under `/assets`; the
  main JavaScript file drops from 849,716 to 224,735 bytes on the wire.
- The Agents tab shows an inline message instead of a blank modal when a remote
  device opens a host-only feature.
- README, TUTORIAL, DOCUMENTATION and TROUBLESHOOTING explain the new default.

### Fixed

- An empty **Notice** dialog appeared when a caller passed a bare string to
  `showAlert`. Strings are now treated as the message.
- Directory traversal in the static file server.

### Verified

- `npm test`: 390/390.
- Frontend build: passes.
- Contrast audit: 310/310 (new text uses existing audited tokens).
- Real server: loopback bind; `/../config/...` returns 404; foreign `Origin`
  returns 403; lock page 200; wrong code 401; right code 303 with a signed
  cookie; remote `/api/network` without the code; terminal, plugins and backup
  403 from a remote session; gzip size above.
- Browser: enabled phone access, logged in with the code, opened Settings; the
  remote card shows On, the URL and the host-only note. The host card was
  checked with a mocked status response.

### Not verified

- A real phone or tablet, Safari/Firefox, and a screen reader were not run.
- The host card layout was checked with a mocked `/api/network` response; the
  endpoint itself was tested with curl and the end-to-end test.
- FAT/exFAT ignores file modes.

## [1.45.0] — 2026-12-11

### Added

- **Copy any chat message.** Every user and assistant message has a **Copy**
  button under the bubble. It writes the message text (code blocks included)
  to the clipboard, shows **Copied** for 1.6 s, and falls back to a hidden
  textarea + `execCommand("copy")` when the async Clipboard API is unavailable
  (plain HTTP on a LAN address, older browsers).
- **Export the conversation as Markdown.** The chat header has an **Export .md**
  button (icon only on a phone). It downloads `<conversation-title>-<date>.md`
  with `## User` / `## Assistant` headings, fenced code blocks unchanged,
  thinking in a collapsed `<details><summary>Thinking</summary>` block, and
  sources as links. It is disabled while a reply streams or when the chat is
  empty.
- **Keyboard navigation in the sidebar.** The 18 workspace entries and the 3
  saved-chat rows are now `role="button"` with `tabIndex={0}`: **Tab** reaches
  them, **Enter** or **Space** opens them, `aria-current` marks the active
  workspace, and focus draws a visible 2 px outline. The history arrow stays a
  separate button with `aria-expanded`.
- `scripts/tests/chat-export.test.cjs`: 5 tests for the Markdown builder
  (roles, code fences, reasoning, sources, filename).

### Changed

- The chat header wraps on screens ≤ 640 px; the context gauge keeps only its
  ring and Export keeps only its icon, so nothing overlaps.
- `.sidebar-history-item` gets the same visible focus ring as the other
  controls.

### Verified

- `npm test`: 380/380 (the 375 existing tests + the 5 new ones).
- `npm --prefix app/frontend run build`: passes.
- `node scripts/dev/theme-contrast.cjs`: 310/310 pairs meet WCAG AA.
- Browser: Copy changes to **Copied**; the exported file contains both roles,
  the `js` code block and the Thinking block; Tab reaches a sidebar entry, Enter
  and Space switch tabs, and the focus outline is visible.

### Not verified

- Reading the clipboard back was blocked in the preview browser. Copy was
  checked through the **Copied** state, which is set only after `writeText`
  resolves, not by reading the clipboard contents.
- Safari, Firefox and a real screen reader were not run.

## [1.44.0] — 2026-12-11

### Added

- **Gallery thumbnails and lazy loading.** The grid used to download every
  full-size PNG; a folder with hundreds of images was slow to open and heavy
  on the USB stick's bandwidth.
  - Each card now loads a 400 px JPEG from `GET /api/output-thumb`. The
    lightbox and the Download button still use the full file.
  - New images get their thumbnail from the browser's canvas at save time, so
    no server image library is needed. Older images use ffmpeg when it is
    installed; without it, the browser makes one on first view and uploads it
    once (`POST /api/output-thumb`), so the next visit is fast.
  - Thumbnails live in `app/cache/thumbnails` (a cache, not a backup) and are
    deleted with their image.
  - The grid renders 48 cards at a time and adds the next page when the
    sentinel reaches the viewport. Each image is requested only when its card
    is near the screen (IntersectionObserver + `loading="lazy"`).
- `scripts/tests/thumbnails.test.cjs`: 12 tests for the cache name, the data
  URL validation, the size limit, the ffmpeg queue and the partial-file cleanup.
- `scripts/dev/gallery-thumbs-e2e.cjs` (`npm run test:gallery-e2e`): 18 checks
  against a real studio — a save with a thumbnail, the fallback for an old
  image, the client upload, a path traversal, a non-image payload and deletion.

### Changed

- `GET /api/outputs` now returns `filename` and `thumbUrl` for each image.
- The Generator's recent-images strip uses the thumbnail when it has one.
- The gallery caption and model line use the variant surface, which is defined
  in every theme (the old `surface-container-low` token was missing).

### Verified

- `node --test scripts/tests/thumbnails.test.cjs`: 12/12.
- `node scripts/dev/gallery-thumbs-e2e.cjs`: 18/18.
- `npm test`: 375/375. Frontend production build passes. Contrast audit:
  310/310 (one new pair for the gallery caption).
- Live at 1280 px and 360 px: 60 test images, 48 cards at first, 60 after
  scrolling; a reload made 0 full-image requests and only thumbnail requests;
  the lightbox loaded `/api/output-file`; the client fallback cached a 1.6 KB
  JPEG for an image that had none.
- Not verified: a real ffmpeg run (ffmpeg is not installed in this VM), so the
  server-side thumbnail path is covered by a fake runner in the unit tests, not
  by a real binary. The phone layout was checked at 360 px in a desktop
  browser, not on a real phone.

## [1.43.0] — 2026-12-11

### Added

- **A global activity centre in the top bar.** Downloads, video renders,
  backend installs and the USB copy are now visible from every screen, with an
  alert when a job finishes or fails.
  - `GET /api/activity` aggregates the single download, the parallel batch, the
    backend installers, the video-model downloads, the video tasks and the USB
    migration into `{ok, active, recent}`. `scripts/server/activity.cjs` holds
    the normalisation and a tracker that keeps the last 8 results for 30 min.
  - The top-bar button shows a spinner and a count while something runs. Its
    panel lists **Running** with progress, speed and ETA, and **Finished** with
    the result. A row opens the screen that owns the job (Model Manager, Video,
    Install, Control).
  - A finished job raises a toast in the bottom-right with **View** and
    **Dismiss**, and the tab title carries `(n)` while jobs run. Results that
    were already there when the app opened are shown in the panel but do not
    replay an alert; the seen keys live in `localStorage`.
  - A job that starts and finishes between two polls (a short motion render) is
    still reported, because the tracker keeps fresh finished items it never saw
    running.
- `scripts/tests/activity.test.cjs`: 13 tests for the normalisation, the
  running → done/failed/cancelled transitions, the 8-result cap, the 30-minute
  window and the fresh short job.
- `scripts/dev/activity-e2e.cjs` (`npm run test:activity-e2e`): 16 checks
  against a real studio — a slow download, a motion render, both results, a
  cancelled download and no duplicate on a repeated poll.

### Changed

- Downloads and batch items now record `startedAt` and `finishedAt`, so the
  activity centre can time a result.
- The activity panel uses the opaque background token instead of the
  translucent surface, and its mobile layout is pinned to the bar: at 360 px it
  spans the screen instead of hanging off the left edge.

### Verified

- `node --test scripts/tests/activity.test.cjs`: 13/13.
- `node scripts/dev/activity-e2e.cjs`: 16/16.
- `npm test`: 363/363. Frontend production build passes. Contrast audit:
  300/300 (10 new pairs for the panel, its meta text and its hovered row).
- Live in the app at 360 px and 1280 px: badge `1`, title `(1) …`, panel
  “RUNNING (1) … 8% • 3.1 MB/s • ETA 18s”, then “FINISHED … Downloaded” and the
  toast “Download · Finished” with View; View switched to Model Manager. A
  motion render appeared as `VIDEO · Finished` with its prompt.
- Not verified: a real backend install and a real USB migration were not run
  through the panel; their rows come from the same normalisation and are
  covered by unit tests only. The phone layout was checked at 360 px in a
  desktop browser, not on a real phone.

## [1.42.0] — 2026-12-11

### Added

- **Model downloads resume where they stopped.** A dropped connection used to
delete the `.part` file and send the next attempt back to byte 0 — painful for
a 4 GB GGUF and hours of wasted bandwidth for a 16 GB video model.
  - `scripts/server/resumable-download.cjs` keeps the partial file, asks the
  server for the missing bytes with an HTTP `Range` request, and retries a
  dropped transfer three times on its own from the byte it reached.
  - It covers the single download (image, text, speech, TTS), the parallel
  batch (up to three files at once) and the local video models.
  - Servers that ignore `Range` restart from zero instead of appending a second
  copy, and a mismatched `Content-Range` also restarts cleanly.
  - If all four attempts fail, the message says the partial file is kept and
  that pressing **Download** again resumes it. Only **Stop** deletes it.
- `scripts/dev/download-resume-e2e.cjs` (`npm run test:download-e2e`): 25
checks against a real studio and a local origin that drops the first
connection, then serves ranges. The saved model is compared by SHA-256.
- `scripts/tests/resumable-download.test.cjs`: 8 tests for a clean download,
resume after an abort, a server ignoring `Range`, an already complete `.part`,
a 404, the retry budget and cancel.

### Changed

- The line under a download reports **resumed at …** when bytes came from an
earlier run and **Reconnecting (1/3)** while it waits, instead of showing
"0 MB/s • ETA 0s". The progress starts at the resumed offset.
- The Video screen counts the bytes already on disk, so its percentage stays
correct when a video model resumes.

### Verified

- `node --test scripts/tests/resumable-download.test.cjs`: 8/8.
- `node scripts/dev/download-resume-e2e.cjs`: 25/25 — first attempt dropped at
946 KB, the retry asked for `bytes=946008-`, the finished file matched the
original SHA-256, a batch download resumed at 204 KB, and Stop removed the
partial file.
- `npm test`: 350/350. Frontend production build passes. Contrast audit: 270/270.
- Live in the app: a 120 MB download from a local origin dropped its first
connection at 20 MB. Model Manager showed “Reconnecting (1/3) • the partial
file is kept”, then “7.8 MB/s • resumed at 20.0 MB”, and the finished file was
120 MB with `resumedFrom: 20971520`.
- Hover and disabled states were measured in the running app in all ten themes:
nav hover 4.77–7.52:1 and the Studio Agent primary button hover 5.25–9.02:1.
At 360 px, Video Generator, Code Agent and Studio Agent still scroll only
vertically.
- Not verified: no real Hugging Face download was repeated here. The video-model
path uses the same helper but was not run against the network. The phone layout
was checked at 360 px in a desktop browser, not on a real phone.

## [1.41.0] — 2026-12-09

### Fixed

- **Hover, selected and disabled states were still below 4.5:1 in nine of the ten
  themes.** The contrast audit now covers the states as well as the resting
  pairs: 15 state pairs failed on top of the 100 that already passed.
  - Selected nav items were 4.34–4.44:1 in Nord, Sakura and Liquid Glass, and the
    hovered nav row, outlined action and secondary chip were 4.39:1 in Sakura,
    because the accent is also the text colour on a tinted surface. The light
    accents were darkened a step: Nord `#4a6a94` → `#44618a`, Sakura `#b74a61` →
    `#a83f55`, Liquid Glass `#3f5dd9` → `#3a55c9`. That also raises every white
    label on the filled button.
  - The error button's hover label was 3.5–4.1:1 in the four light themes: it
    used the literal `#e11d48`, which is 4.4:1 on white before the pink wash is
    added. It uses the error token now, and the light reds were darkened (Light
    `#d53d3d` → `#c22f2f`, Nord `#a94f59` → `#9c4650`, Sakura `#bf4545` →
    `#b03b3b`, Liquid Glass `#c33a4b` → `#b53342`).
  - Cyberpunk's filled button hover was 4.17:1: the fill was darkened 12 % while
    the label is near-black. Dark themes now lift the fill by 12 % instead.
  - The disabled error action was 4.33:1 in Dracula; disabled actions are neutral
    with the red kept in the border.
- **Hardcoded green, red and amber labels in the remaining screens.** The Agents
  and Server “Installed / Running” chips (`#2e7d32`) measured 2.98–4.33:1, Coach
  Studio's MCP error (`#d1242f`) 3.24:1, and Control Center's loaded/failure/
  space labels (`#16a34a`, `#dc2626`, `#d97706`) 3.08–4.02:1. They use the theme
  tokens; the amber is mixed towards the body text. Gallery's lightbox Download
  link kept a white label when hover turned its background light (1.65:1); it now
  uses a dedicated white-on-alpha style.
- **Inline opacity on meta text.** Code Agent role labels, step counts, file
  sizes and the sidebar timestamps dimmed their text to 2.6–3.8:1. They use the
  muted body token at full opacity.

### Changed

- **Phone layout for the three screens.** At 360–390 px the fixed Jarvis button
  sat on the Code Agent Stop button and on the composer: the button is 44 px and
  the Code Agent card, the Video screen and Agent Studio reserve a lane for it.
  The Code Agent workspace path takes its own line and ellipsises, long connector
  URLs and chips wrap, the status row and the video history footer wrap, and the
  Video header no longer squeezes its title.
- **iOS no longer zooms on focus.** The 16 px field rule in `mobile.css` lost to
  the `.m3-input` / `.sc-field` class rules (14 px), so it had no effect. It now
  wins for every input, select and textarea.

### Added

- The audit reports `Hover`, `Selected`, `Active`, `Disabled`, `Success chip` and
  `Warning text` pairs: 270 checks across the ten themes. `--base` limits it to
  the resting pairs.

### Verified

- `node scripts/dev/theme-contrast.cjs`: 270/270 pairs pass, 0 fail.
- Hover colours read back from the running app: Code Agent secondary chip
  5.74:1 (light), Video outlined action 5.62:1 and Studio Agent button 6.55:1
  (dark).
- Phone screens reviewed at 360×710 in Dark and Light for Video Generator, Code
  Agent and Studio Agent; no horizontal overflow on any of the three.

## [1.40.0] — 2026-12-08

### Fixed

- **21 text/surface pairs in the ten themes were below 4.5:1.** A WCAG audit of
  every theme block in `App.css` now measures 100 pairs; all of them pass.
  - Sub-description text (`--md-sys-color-outline-variant`) was 1.2–2.5:1 on the
    light surfaces (Nord, Sakura, Light Default) and 3.9:1 on Dark: readjusted so
    muted copy is quiet but legible.
  - Filled button labels: white on Dark indigo was 4.47:1, Nord blue 4.03:1,
    Sakura pink 3.89:1, Cyberpunk neon 3.78:1, OLED blue 3.68:1. Each theme now
    pairs a lighter primary with a label that reaches 5:1 or more.
  - Error text was 3.45–3.72:1 in the three light themes; the reds were darkened.
  - The “engine ready” success label was 1.8–2.5:1 in light themes; the success
    token is now readable as text and still a valid dot colour.
  - Dracula secondary text (`#6272a4` on `#282a36`) was 3.26:1 → 5.3:1.
  - Both Liquid Glass themes used 12–30 % white/black alphas for outline colours,
    which rendered as 1.3–2.4:1 text. They are solid tones now.
- **Outlined buttons had an invisible edge in the dark themes** and disabled
  Filled/Error buttons faded to 45 % opacity; both now read as buttons.
- **Agent Studio status colours and muted copy.** Successes, failures and fit
  labels were hardcoded for light bubbles (`#16a34a`, `#dc2626`, `#2563eb`), and
  `sc-empty`, `sc-row-meta` and the auto-pilot reasons sat at 65–70 % opacity.
  They use the theme tokens at full opacity now; a disabled primary button keeps
  its shape instead of a muted label on a coloured fill.

### Changed

- **Video Generator joined the shared control vocabulary.** Its 16 inputs each
  carried an inline 8 px padding, 8 px radius and `outline-variant` border, so the
  screen showed 30 px fields next to 36 px fields everywhere else. They use the
  shared `.m3-input`; the provider panel gained the same border as its siblings.
- **Code Agent's Send and Save-server buttons had no fill at all.** They asked for
  `.m3-btn-primary`, a class that never existed. It is now an alias of the filled
  button. Diff `+` lines and the model-ready dot used hardcoded `#1a7f37` /
  `#2e7d32`, which disappeared on dark themes; they use the success token.
- Agent Studio fields share the 36 px control height, and the Video screen's
  successful-download and backend-ready lines use the success token instead of a
  fixed green.

### Added

- `scripts/dev/theme-contrast.cjs` — reads the theme blocks out of `App.css`,
  composites the translucent surfaces over their background and checks the 10
  text/surface pairs the UI actually paints in each of the 10 themes. Prints a
  report, `--json` for tooling, exits non-zero below 4.5:1.

### Verified

- `node scripts/dev/theme-contrast.cjs`: 100/100 pairs pass, 0 fail.
- `npm test`: 342/342. `npm --prefix app/frontend run build`: success.
- Screens reviewed at 1440×900 in the cloud browser: Video Generator, Code Agent
  and Studio Agent in Dark, Light, Cyberpunk, OLED, Sakura, Dracula, Nord, Forest
  and both Liquid Glass themes.

## [1.39.0] — 2026-12-08

### Fixed

- **Coach Studio and Control Center opened with their header cut in half.** Both
  put a hero banner in a fixed-height flex column; as a flex child it was allowed
  to shrink, so the banner collapsed to a 42–46 px sliver and the title/description
  were clipped. They no longer shrink: the full hero, its KPI tiles and its chips
  are visible on first paint.
- **Disabled secondary buttons were unreadable.** Code Agent's example prompts,
  style presets and other chips rendered at 45 % opacity; they keep their shape
  and full-contrast label now, with the muted surface carrying the disabled state
  instead of transparency.
- **"Free all memory" was pale red on white.** Disabled danger buttons in the
  Control Center now use a readable red/grey mix instead of a 50 % opacity red.

### Changed

- Control Center cards joined the shared system: 20 px padding, 14 px radius,
  16 px titles, body/meta sizes and the same soft border and shadow as every
  other card.
- The Video screen's title was 28 px inside a card while every page title is
  22 px; it is now 1.32 rem, and the Code Agent examples wrap instead of being
  clipped to one line.

### Verified

- Contrast measured in the Cyberpunk dark theme on the Generator: subtitle 8.9:1,
  output placeholder 8.4:1, chips 7.7:1 — all above AA.
- Screens reviewed in the cloud browser: Coach Studio, Control Center, Code Agent,
  Video, Studio Agent, Image (light and Cyberpunk) and 390 px mobile.

## [1.38.0] — 2026-12-08

### Changed

- **One visual vocabulary instead of per-screen styling.** `ui.css` defines the
  spacing scale (`--ui-space-1…6`), card padding/radius, a 36 px control height
  and a title/section/meta type scale. Cards, titles, buttons, inputs, chips and
  sliders now read the same on the Generator, Chat, Speech, Settings and Install
  screens; screen layouts are untouched.
- **Hierarchy:** page titles are 1.42 rem with a calm subtitle (was 1.6 rem with
  a 0.8 opacity sub-line), card titles dropped from 1.05 rem to 0.95 rem, and
  the image screen's right panel gained an *Output* header with a resolution
  chip so it is no longer an untitled empty box.
- **Density:** card padding 24 → 20 px, card gap 24 → 16 px, fields 18 → 16 px,
  inputs 42 → 36 px, buttons 38 → 36 px, sidebar rows 48 → 40 px. The image
  output panel now fills its card instead of forcing a square with dead space.
- **Consistency:** Install rows (components and engines) share one `.status-row`
  shape and 30 px action buttons; settings sub-sections use small caps labels;
  range sliders put label and value on one baseline; chat composer and chat
  header use the same control heights.
- **Dark themes:** `.m3-btn-secondary` had no rule at all, so style presets fell
  back to the browser's white and glared in every dark theme. They are now
  surface-coloured chips, and the primary button is solid instead of a gradient
  with a glow.
- **Phones:** CPU/RAM chips wrapped into three lines and clipped the status bar
  at 390 px. They are hidden below 640 px (Control Center still shows them), and
  the bar is back to one 46 px row with no horizontal overflow.

## [1.37.0] — 2026-12-08

### Added

- **The image engine installs with one click too.** *Install & History →
  Local engines → Image engine (stable-diffusion.cpp)* downloads the official
  CPU build for Windows, macOS arm64 or Linux x86_64, unpacks it where the
  server already looks (`app/backend/...`) and renames the binary to the name it
  probes. A real 320×320 image was rendered on CPU in 269 s with the bundled
  Realistic Vision model, 20 steps.

### Changed

- **The installer was rewritten around one table.** `installTarget(kind,
  platform, arch)` is the single place that knows an archive, its destination
  folder and its renames; `detect()` and the download/extract path both read
  it. `BackendInstaller` lost its per-kind branches and now just streams the
  archive, reports progress and copes with cancel in one place.
- **Zips are unpacked in-process** (stored + deflated entries) instead of
  shelling out to `tar`, which cannot read zip on Linux. `tar` is still used for
  `.tar.gz` builds.
- The image backend path is re-resolved after an install
  (`refreshImageBackend()`), so the first job after installing no longer says
  *backend missing* until a restart.

### Fixed

- Removed dead code left by earlier passes: the self-recursive
  `removePartFiles()` helper and a no-op guard in the video model download that
  only cleaned `.part` files when the model was already absent.

## [1.36.0] — 2026-12-08

### Added

- **Local engines install from the app.** *Install & History → Local engines*
  installs llama.cpp (text), whisper.cpp (speech) and kokoro-js (voice) with one
  button, downloading the official build for the platform into
  `app/{llm,speech}-backend` and `app/tts-runtime`. Real progress, a Stop button,
  and a panel that says *Manual* where no portable build exists (macOS whisper).
- `GET /api/backends`, `POST /api/backends/install {kind}`,
  `GET /api/backends/install`, `POST /api/backends/install/cancel`.
- `docs/BACKENDS.md` documents the platform matrix and the verified runs.

### Fixed

- **Every JSON POST to a local backend was sent as a GET.** `serve.cjs` had two
  `requestJson` functions and the later one shadowed the payload version, so
  non-streaming text chat, the benchmark, image generation and the OpenVINO
  path all hit the server with no body. Chat answered "HTTP 404: File Not
  Found"; the raw HTTP helper is now `requestHttpJson`.
- **`llama-server` could not start after a fresh install** on Linux: llama.cpp
  ships `libllama-common.so.0` as a symlink and the extractor only copied
  regular files, so the loader failed. Symlinks are followed and modes kept.

### Verified

On Linux x64 with no GPU, after pressing Install once per engine:

- text — `llama-server` on CPU, Qwen2.5-0.5B Q4_K_M answered through
  `POST /api/llm/chat` ("Local models are essential because…");
- speech — whisper.cpp transcribed the JFK sample in 1.1 s, exact quote;
- voice — Kokoro returned a 7.15 s 24 kHz WAV for a French sentence.

`scripts/tests/backend-install.test.cjs` covers the asset names per platform,
unsupported platforms, and detection (including a non-executable binary).

## [1.35.0] — 2026-12-08

### Added

- **The video backend installs itself.** The panel used to say "pip install torch
  diffusers …" and leave it to you; **Install the video backend** now builds a
  private venv in `app/video-runtime`, streams pip's output into the card, shows
  the packages as they are collected, can be stopped, and probes the worker when
  it finishes. Nothing lands system-wide.
- **CPU wheels when there is no GPU:** without VRAM the installer uses
  `https://download.pytorch.org/whl/cpu` — a ~200 MB torch instead of ~4 GB of
  CUDA libraries that could never run on that machine.
- **Stop a model download.** The window with progress now has a Stop button;
  stopping deletes the partial folder and `.part` files, so the next attempt is
  a clean download instead of a half-written diffusers repo. The download state
  also reports which file is in flight.
- `scripts/dev/video-local-e2e.cjs` (also `npm run test:local-video-e2e`): 21
  checks that the catalog fits, the probe is honest, a real Hugging Face
  download streams, cancel leaves nothing behind, and generating without weights
  explains itself. Needs no GPU and skips the network parts when offline.

### Fixed

- **Hugging Face 307s broke downloads.** The repository file list was fetched
  without following redirects, so renamed orgs (`THUDM/CogVideoX-2b` →
  `zai-org/…`) failed with `Hugging Face returned HTTP 307`. Redirects are
  followed now (up to five).
- **`STUDIO_ROOT` hid the shipped workers.** With the data folder on a USB stick
  the server looked for `scripts/video/diffusers_worker.py` and the TTS/OpenVINO/
  CoreML workers under the data root, so local video, Kokoro TTS and the NPU
  paths could not start. `shippedPath()` now resolves code beside the program
  and only data under the data root.
- `app/video-models/` and `app/video-runtime/` are git-ignored: a Wan repo is
  tens of gigabytes and must never be committed.

### Changed

The missing-backend hint names the packages and points at the Install button
instead of only printing a pip command.

## [1.34.0] — 2026-12-08

### Added

- **Preview frame for the offline renderer**: `GET /api/video/motion/preview`
  returns one PNG of the clip being configured, and the Video tab shows it
  before a render — a 640×360 frame is drawn in about 60 ms, so you can see the
  scene, palette and mood change as you edit the prompt instead of waiting five
  seconds to find out.
- **Download button in Video History**, next to Delete: every clip (MP4 or GIF)
  can be saved without hunting for `app/videos`.
- **Jarvis can make a video with nothing configured**: when there is no video
  model and no API key, "génère une vidéo d'un chat sur la lune" now starts the
  offline renderer (scene *Space*, from the prompt) instead of answering with an
  error.
- `scripts/dev/smoke-routes.cjs` GETs every read-only API route and prints the
  ones that answer 5xx or `ok: false`; it is how the 97-route sweep behind this
  release was run.

### Fixed

- **Logging a finished workout no longer scores 0.** `doneSessions` counted only
  sessions whose date had already passed, so marking today's (or a just-finished
  future) session done left the scoreboard at 0/0 and broke the persisted-state
  check. Completed sessions now always count; adherence still only measures
  sessions that were due.
- **Jarvis kept a dangling connector in video prompts**: "une vidéo d'un chat"
  became "d un chat sur la lune" — the extracted prompt now peels `de/d'/du/des/
  of/sur/about…` so the renderer receives "un chat sur la lune".

### Changed

- The offline renderer card is translated (title, description, Seconds, Frames
  per second, Seed, Preview frame, scene hint, Download) in all eight phrase
  languages, and the catalogue test still proves no translation is empty.
- `scripts/tests/motion-render.test.cjs` covers `renderStill` (valid PNG, clamps
  out-of-range positions, different frames at 0 / 0.5 / 1).

## [1.33.0] — 2026-12-08

### Added

- **Real video with no model and no GPU** (`scripts/server/motion-render.cjs`):
  the Video tab can now render an actual H.264 MP4 on any machine. Every frame
  is drawn here — sky gradient, clouds, silhouettes, water with sun glitter,
  rain, embers, snow, city windows, stars, nebula and film grain — and ffmpeg
  encodes the sequence; when ffmpeg is missing the same frames become an
  animated GIF, so the feature never silently does nothing. The prompt picks the
  scene (**ocean, sunset, mountains, forest, city, space, desert, rain, fire,
  abstract**) and modifiers (**night, neon, winter, autumn, fog**), so two
  prompts really do look different. It is labelled *Motion renderer (offline)*
  in the history: motion graphics, not a latent video model.
- **`render_motion` agent tool** (`media.video`): the agent draws, encodes and
  reports the clip, with the scene, size, fps, duration and soundtrack. This is
  the video tool to use when `generate_video` has no weights or API key to work
  with.
- **Offline renderer provider in the UI**: pick *🎨 Offline motion renderer* in
  **Video Generator → Provider Settings**, choose seconds, fps and seed, and the
  same prompt textarea drives it. The generated clip lands in Video History and
  plays inline.
- **`GET /api/video/motion`** lists the scenes; `POST /api/video/motion` starts
  a render; `GET /api/video/catalog` now carries `motionScenes`.

### Fixed

- **The phone layout showed an empty page.** Under 820 px the sidebar becomes a
  full-width top bar, but `.app-container` stayed `flex-direction: row`, so
  `.main-content` was given a `flex-basis` of 0 and measured **0 px** wide — the
  tab strip loaded above nothing. The shell now stacks, the content fills the
  screen, and the mobile settings page renders (checked at 390 × 844).
- **`npm run dev` never showed generated media**: Vite proxied `/api` but not
  `/videos` or `/music`, so every video player and soundtrack 404'd in the dev
  preview. Both are proxied now.
- **The settings count stayed English** in all nine languages ("3 settings"); it
  reads "3 paramètres", "3 إعدادات"…

### Changed

- `scripts/tests/motion-render.test.cjs` (6 tests) pins the renderer: prompt →
  scene, modifier detection, clamped plans, byte-identical frames for the same
  plan, different pixels for different prompts, a valid PNG that inflates to the
  right scanlines, and one callback per frame.
- `docs/MEDIA.md`, `docs/AGENT.md` and the README describe the offline renderer
  and the new tool.

## [1.32.0] — 2026-12-08

### Added

- **`gallery_list` and `gallery_delete` agent tools**: the agent can finally
  see the images it generated (prompt, model, seed, size, metadata file) and
  clean them up. Listing is gated by `media.image`; deletion needs
  `files.write` and always asks first, with the file names in the preview.
- **Right-to-left Arabic** (`App.jsx`): the document direction and `lang` now
  follow the chosen language, so Arabic mirrors the layout instead of showing
  Arabic text inside a left-to-right page.
- **Translated remaining screens**: Model Manager (title, the four model
  libraries, local import), Control Center, Install & Components, Plugins, Local
  Server, Terminal, AI Agents, Coach profile, plus their subtitles and
  "Save Changes".

### Changed

- **The i18n catalog is now testable data** (`app/frontend/src/i18n/catalog.mjs`):
  the languages, the 60 keyed entries and the phrase catalog moved out of the
  React module, and `index.js` keeps only localStorage, the subscription and
  `useLanguage()`. `scripts/tests/i18n.test.cjs` now proves that all nine
  languages carry every key, that no translation is empty, that no language
  invents a key English does not have, and that unknown sentences fall back
  unchanged.
- `scripts/tests/agent-tools.test.cjs` turns the tool registry into a contract:
  every tool must declare a capability, help text and a run function, and the
  destructive tools must keep their approval gate.
- `docs/AGENT.md` documents all 25 studio tools with their permissions.

## [1.31.0] — 2026-12-08

### Added

- **Translated screens** (`tr()` in `app/frontend/src/i18n/index.js`): the
  Image Generator, Video Generator, Gallery, Music Studio and Text Chat screens
  now go through the catalog, and each of them subscribes to the language with
  `useLanguage()` so a change applies without leaving the tab. Screens are
  translated label by label: an unknown sentence returns unchanged, so a
  half-translated screen never shows a key.
- **`music_list` and `process_music` agent tools**: the agent can list the Music
  Studio library and apply the audio tools (trim, fades, gain, speed, filters,
  reverse, loop, normalise) to a track, always writing a new copy.
  `processSavedTrack` in `scripts/server/music-library.cjs` now backs both the
  HTTP route and the tool, so the two cannot drift.

## [1.30.0] — 2026-12-08

### Added

- **Interface language** (`app/frontend/src/i18n/index.js`): a keyed catalog
  for English, French, Spanish, German, Italian, Portuguese, Arabic, Chinese and
  Japanese, with `useLanguage()` so the navigation and the agent screen switch
  instantly instead of after a reload. **Settings → Appearance → Language**
  picks the language; a missing entry falls back to English rather than showing
  a raw key. The navigation, the sidebar footer, the settings page and the Code
  Agent screen are translated.
- **`generate_music` agent tool** (`scripts/server/music-library.cjs`): the
  agent can now compose a full track (lo-fi, synthwave, ambient, chiptune) with
  chords, bass, drums and a lead, and it lands in the Music Studio library with
  its waveform, analysis and MIDI export. `generate_sound` keeps the effects and
  short beds and now says so, so the agent does not confuse the two.

### Changed

- `POST /api/music/generate` and the new tool share one code path
  (`buildMusicTrack` + `saveMusicTrack`), so a track made by the agent is
  byte-for-byte the same shape as one made by hand.

## [1.24.0] — 2026-12-07

### Added

- **Device pairing** (`scripts/server/devices.cjs`): the studio issues a
  six-digit code that expires after 10 minutes and works once. Another device
  redeems it at `POST /api/devices/join` and receives a token plus the studio's
  LAN URL, then appears in **Studio Agent → Cluster → Link a device** with a
  removable entry. Tokens are never listed, and the LAN address is shown so the
  Android app or a second computer can join without typing an IP by hand.

## [1.23.0] — 2026-12-07

### Added

- **Subagents** (`scripts/server/subagents.cjs`): the main agent can hand up to
  four independent tasks to child agents. Each runs in its own session with the
  full tool set, at most two at a time, with a timeout, and returns a report the
  parent folds into its answer. Agent tool `spawn_subagents`, HTTP
  `POST /api/agent/subagents`, gated by `files.write`.
- **Mobile shell** (`app/frontend/src/mobile.css`): below 820 px the sidebar
  becomes a compact, scrollable tab strip, grids collapse to one column, modals
  and Jarvis fit the screen, and inputs use 16 px text so phones do not zoom.
  The Android app therefore opens the **whole** studio — every tab, agent,
  plugin and setting — adapted to the phone, instead of a cut-down page.

### Notes

- The Android app remains a shell around the studio running on your computer:
  the backend needs Node, Python/PyTorch and the model files, which Android
  cannot run from an APK. The UI itself is now fully mobile.

## [1.22.1] — 2026-12-07

### Added

- **GPU cluster** (`scripts/server/gpu-cluster.cjs`): any llama.cpp, Ollama,
  LM Studio or vLLM server on the network becomes a node. The studio probes
  `/v1/models` (falling back to `/health`), ranks nodes by requested model and
  current load, and sends OpenAI-compatible completions to the least busy one.
  Agent tools `cluster_status` and `cluster_chat`.
- **Desktop control** (`scripts/server/desktop-control.cjs`): screenshots,
  mouse move/click/scroll and keyboard input on Windows (PowerShell + .NET),
  macOS (osascript/screencapture) and Linux (xdotool/scrot). Argument vectors
  only, validated coordinates, explicit refusal when no tool is installed. Agent
  tool `computer`, gated by `shell.run`.
- **Studio Agent → Cluster tab**: add/probe/delete nodes, remote completion test,
  and the real desktop capability report with a screenshot button.

### Fixed

- The connector agent tool asked for the non-existent `net.fetch` permission;
  it now uses `network.fetch`, so `connector_send` can actually run.
- Entering the setup wizard without saved permissions now grants every capability
  instead of leaving the switches empty.

## [1.22.0] — 2026-12-07

### Added

- **Studio Agent tab**: one place for the agent's long-term memory, skill
  playbooks, connectors, phone link, autonomy budget, API keys and USB transfer.
- **Long-term memory** (`scripts/server/memory.cjs`): durable notes with tags and
  importance, deterministic keyword recall, a prompt-ready context block, and
  agent tools `memory_save` / `memory_search`. Jarvis and remote commands leave a
  note automatically.
- **Skills the agent loads itself** (`scripts/server/skills.cjs`): every
  `SKILL.md` under `skills/` is discovered, matched against a request and loaded
  full-text through `skills_list` / `skill_load`.
- **Connectors** (`scripts/server/connectors.cjs`): GitHub (repo, issues, open
  issue, comment), Telegram, Discord webhooks and generic HTTP, with masked
  secrets and an agent tool `connector_send`.
- **Telegram remote** (`scripts/server/telegram-bot.cjs`): real long-polling bot;
  approved chat ids only, `/start`, `/status`, Jarvis commands, long answers
  split under Telegram's limit.
- **Long-horizon planner** (`scripts/server/autonomy.cjs`): decides continue/stop
  from step and time budgets, completion markers and repeated answers.
- **Curated model shelf** (`scripts/server/model-suggestions.cjs`): chat, code,
  uncensored, MoE (Qwen3 30B-A3B, Mixtral, DeepSeek V2 Lite), vision, SDXL,
  FLUX, Whisper and video families, filtered by RAM/VRAM and the setup language.
- **Setup v2**: language step (10 languages), per-category model shelf with
  "download everything recommended" (queued, one at a time), optional cloud API
  keys, and every agent permission granted by default.
- **Move transfer**: `POST /api/migrate/start` accepts `mode: "move"`, deleting
  the copied data/model folders only after the copy verifies as complete. Skills
  are never deleted; the default stays `copy`.
- **Jarvis speaks**: spoken replies through the system voice (toggle), next to
  the existing speech input.
- **Android companion** (`android/`): WebView app for the studio running on your
  computer, microphone support, address dialog, back navigation; built by
  `.github/workflows/android.yml` and attached to `v*` releases.

### Changed

- The setup wizard suggestions now come from the curated shelf instead of the
  narrow text-only list.

## [1.21.0] — 2026-12-07

### Added

- **Real local video models** (`scripts/server/video-catalog.cjs` + `scripts/video/diffusers_worker.py`):
  Wan 2.1 1.3B/14B, Wan 2.2 TI2V 5B, LTX-Video 0.9.5, CogVideoX 2B/5B,
  HunyuanVideo, Mochi 1, Stable Video Diffusion XT and AnimateDiff Lightning,
  plus MiniMax Hailuo 02/H3 and Wan 2.5 in the same picker. Each model carries
  its weight size, minimum VRAM, resolution, steps and a plain-language fit
  verdict for this machine; weights download from Hugging Face three files at a
  time with progress, and rendering streams live progress from the Python
  worker.
- **MP4 output with audio** (`scripts/server/video-render.cjs`): PNG sequences
  become H.264 MP4 (`yuv420p`, `+faststart`) through ffmpeg, and a generated
  soundtrack or a Music Studio track is muxed in as AAC. Without ffmpeg the
  studio writes a GIF plus the WAV and says so — it never reports a video it
  did not make.
- **Soundtrack generation**: 8 procedurally synthesised music beds (cinematic,
  epic, ambient, lo-fi, dark, tension, upbeat, playful) with preview, and a
  **20-effect sound bank** (`scripts/server/sound-design.cjs`) — whoosh,
  impact, explosion, rain, thunder, wind, birds, city, engine, heartbeat,
  laser, glitch, UI clicks, alarm… rendered offline to WAV.
- **Agent terminals for installed CLIs** (`scripts/server/cli-agents.cjs`,
  `scripts/server/cli-sessions.cjs`): scans PATH, `~/.local/bin`, `~/.bun/bin`,
  `~/.cargo/bin`, npm/pip globals and `app/agents/bin` for Claude Code, Codex,
  Qwen Code, OpenCode, Aider, Gemini CLI, Crush, Goose, Cursor Agent and
  Copilot CLI, then opens a real pseudo-terminal session per agent, streams its
  output, forwards keystrokes and can point it at the local llama.cpp server.
- **System actions**: `/api/system/info` and `/api/system/open` (file manager,
  native terminal, http(s) URL), plus Home / OS files / OS terminal buttons in
  the Terminal tab.
- **Installable plugins** (`scripts/server/plugin-runtime.cjs`): install from a
  git URL or npm package into `plugins/`, declare named actions with their own
  command and payload schema, run them with a timeout and parsed JSON, and
  expose every enabled action to agents.
- **New agent tools**: `video_models`, `generate_sound`, `render_local_video`
  (reviewed, permission-gated).

### Checks

- `node --test scripts/tests/*.test.cjs` — **241 tests, 0 failures** (43 new).
- `node scripts/dev/media-e2e.cjs` — **43 checks** against a live studio:
  catalog, WAV effects, stereo soundtrack, fake-CLI detection, live terminal
  session with input, plugin action, system info and every error path.
- `STUDIO_FFMPEG=… node scripts/dev/video-render-e2e.cjs` — real MP4 verified
  with ffprobe: H.264 video and AAC soundtrack, both 2.000 s.

## [1.20.0] — 2026-12-07

### Added

- **Auto model pilot** (`scripts/server/orchestrator.cjs`): classifies every
  downloaded model (family, parameters, quantization, vision, auxiliary files),
  estimates its real footprint (weights + KV cache), scores it against RAM/VRAM
  and the task, and loads the best one — never offering a model that cannot fit.
- **Agent permissions**: 12 capabilities (models, media, files, shell, network,
  USB migration) stored in `app/config/agent-permissions.json`. Denied tools
  return a readable tool result instead of crashing, and the agent prompt lists
  exactly what is granted. Editable in the Control Center, in Code Agent, or by
  voice.
- **Studio tools for the agent**: `studio_status`, `models_list`,
  `model_recommend`, `model_auto`, `model_load`, `model_unload`,
  `generate_video`, `download_model`, `migrate_studio` — reviewed tools wait for
  approval and show a preview.
- **First-run setup wizard**: hardware summary, installed components, curated
  model suggestions with known-good links sized for the machine, permission
  choices and a checklist. Reopenable at any time.
- **USB-to-USB migration** (`scripts/server/migrate.cjs`): copies settings,
  chats, coach data, outputs, skills and optionally models to another drive with
  a manifest, free-space check, cancellation and a real verification walk. The
  source is never modified.
- **Jarvis mode** (`scripts/server/jarvis.cjs`): a floating panel with live
  counters and bilingual (FR/EN) typed or spoken commands — status, load the
  best model, load a named model, unload memory, render a video, grant a
  permission, migrate, open a tab.
- **Control Center tab** and **model-type icons** everywhere (text, code, vision,
  image, video, speech, TTS, embeddings, auxiliary files) with family tints.
- **Tests**: 37 new unit tests (orchestrator, Jarvis, migration, agent tools and
  permissions) and `scripts/dev/control-e2e.cjs` (37 checks on a real server).

### Changed

- The Code Agent shows its capabilities and can change them mid-session; the
  permission list is persisted with each session.
- Plugin registry gains `jarvisMode`, `modelOrchestrator` and `studioControl`.

### Fixed

- Migration status never reports an inactive copy without its summary, so a
  polling UI cannot show "done" without a result.

## [1.19.0] — 2026-12-07

### Added

- **Coach Studio — a real coaching agent.** A new tab that keeps a periodized
  plan (10 goal templates, Foundation → Build → Peak → Deload, a weekly review
  session), daily check-ins, habits, long-term memory and a live scoreboard:
  readiness, momentum, adherence, streaks, an 8-week heatmap, weekly bars,
  generated insights and a written weekly review.
- **MCP client** (`scripts/server/mcp.cjs`): dependency-free JSON-RPC 2.0 over
  stdio (newline framing) and Streamable HTTP (JSON or SSE, session ids),
  with `initialize`, paginated `tools/list` and `tools/call`. Server configs are
  validated and tokens never leave the server.
- **Skills**: 10 built-in Markdown playbooks in `skills/coach/` (GROW, habit
  design, progressive overload, sleep reset, deep work, learning science,
  behaviour change, simple nutrition, recovery & pain triage, MCP workflow),
  toggleable in the UI, plus custom skills written to `app/coach/skills/`.
- **Coach tool loop**: `get_progress`, `save_memory`, `update_profile`,
  `create_plan`, `complete_session`, `log_checkin`, `add_habit`,
  `weekly_review`, `search_web`, and any connected MCP tool
  (`mcp__<server>__<tool>`) — 6 steps max, every call shown as a chip.
- **Deterministic offline coach**: with no model loaded (or when the model
  fails) it answers from the live state in English or French, with safety triage
  for red flags instead of a dead end.
- **New API surface**: `/api/coach` plus profile, plan, session, check-in,
  habits, memory, skills, MCP and message routes, documented in `docs/COACH.md`,
  and a **Coach Studio** entry in the plugin registry.
- **Tests**: `scripts/tests/mcp.test.cjs` (6) and `scripts/tests/coach.test.cjs`
  (22), a stdio MCP fixture, and `scripts/dev/coach-e2e.cjs`.

### Changed

- The frontend gains a dedicated `CoachStudio` component and stylesheet,
  registered in the sidebar, the command palette and the tab router.
- The single executable now bundles `skills/**/*.md`.

### Verified

- **161 unit tests** pass (`node --test scripts/tests/*.test.cjs`).
- **`node scripts/dev/coach-e2e.cjs` → 27/27**: plan generation, session
  logging, check-in readiness, habit toggle, memory, skill
  toggle/create/delete, MCP registration/connect/call, tool catalog, the offline
  chat answer, persistence and the API's error paths — against a real studio and
  a mock MCP HTTP server.
- `npm run build` (frontend) passes.

## [1.18.1] — 2026-12-07

### Fixed

- **MIDI export for v1 tracks**: metadata saved before v1.17 kept only
  `{bar, degree}` with no note names, so those tracks exported an empty MIDI
  timeline. Chord tones are now rebuilt from the stored key and scale with
  `degreeToMidi` (newly exported from the audio engine), and the e2e suite
  strips note names from a track to verify the fallback (`bars × 6` note-ons).

## [1.18.0] — 2026-12-07

### Added

- **MIDI export** for every track: `GET /api/music/midi?id=<id>` returns a
  Standard MIDI File (type 0, 480 PPQ) with the chord pads, a root bass line on
  beats 1 and 3, an octave sparkle and the track tempo/name, plus **MIDI**
  download buttons in the studio. New dependency-free writer in
  `scripts/server/midi.cjs`.
- **Legacy library repair**: tracks rendered before v1.17 have no peaks or
  analysis metadata, so `GET /api/music` now rebuilds both from the WAV once and
  writes them back — old tracks get a waveform and a level readout.

### Verified

- **133 unit tests** pass (6 new in `scripts/tests/midi.test.cjs`: header and
  track length, tempo/time-signature/name meta events, pad+bass note numbers and
  ticks, empty-bar timeline, empty progression, note parsing and BPM clamping).
- **`node scripts/dev/music-e2e.cjs` → 26/26**, now also checking the MIDI
  response (`audio/midi`, valid type-0 header, `bars × 6` note-ons), the 404 for
  unknown ids and the metadata backfill after peaks/analysis are stripped.
- Frontend build passes.

## [1.17.0] — 2026-12-07

### Changed

- **Music Studio v2** — every render is now **stereo at 44.1 kHz** instead of
  mono at 24 kHz. Pads/bass/leads are detuned and panned, the lead bus has a
  ping-pong delay, and drums use per-style patterns; each style got its own
  filter and dynamics settings.
- **Audio engine rewrite** (`scripts/server/audio.cjs`): interleaved stereo
  encode/decode, ADSR envelopes on every voice, one-pole low/high-pass filters,
  ping-pong delay, transparent soft-knee limiter above 0.9, RMS/peak/crest
  analysis, waveform peaks and note-name helpers.
- **Audio tools** gained fade curves (`linear`/`exponential`/`logarithmic`),
  gain (−12…+12 dB), low-pass, high-pass, reverse and loop-to-length, all on a
  copy with the applied `ops` saved in the metadata.
- **Music Studio UI**: waveform drawn from stored peaks with click-to-seek and a
  playhead, Space to play/stop, Surprise me, Variation, track filter, level
  readout (peak/RMS dB, stereo/mono) and a collapsible advanced tool panel.

### Fixed

- Two edits of the same track in the same second no longer overwrite each other:
  edit ids now carry a timestamp **and** a random suffix.
- `softClip` used to compress every sample (a 0.8 peak came out at 0.66); it now
  leaves signals below 0.9 untouched.
- Mono voices in the synth wrote into a missing stereo buffer, which crashed
  renders; mono and stereo targets are both handled.

### Verified

- **127 unit tests** pass in total; `scripts/tests/audio.test.cjs` now holds
  **15** (stereo round-trip, mono compatibility and header rejection, trim range,
  fade curves, gain/reverse/limit, filter attenuation both ways, speed/loop,
  stereo processing, analysis, waveform peaks, stereo render structure, seed
  determinism, every style audible and unclipped, parameter clamping, note names).
- **`node scripts/dev/music-e2e.cjs` → 22/22** on a real studio: stereo decode,
  channels differing, analysis/peaks present, named chords, 2× edit, filtered/
  reversed/looped/−6 dB edit with measured RMS drop, list of three and deletion.
- Frontend build passes (`npm run build`).

## [1.16.0] — 2026-12-07

### Added

- **Music Studio** tab: offline procedural music in four styles (lo-fi,
  synthwave, ambient, chiptune) with root note, scale, tempo, bars and seed.
  Renders are 24 kHz 16-bit mono WAV files saved under `app/music/` and served
  at `/music/<file>.wav`; the response includes the chord progression.
- **Audio tools**: trim silence, fade in/out, speed (0.5–2× by resampling) and
  normalise, applied to a copy so the original is preserved.
- **New audio engine** `scripts/server/audio.cjs`: WAV encode/decode (PCM 16),
  trim, fades, normalise, resampling, concatenation and a deterministic synth
  (sine/triangle/square/saw oscillators, ADSR envelopes, kick and hat).
- **API**: `GET /api/music`, `POST /api/music/generate`, `POST /api/music/process`,
  `POST /api/music/delete`, `GET /music/<file>`, plus a `musicGeneration` plugin
  gate and sidebar/command-palette entries.

### Verified

- **123 unit tests** pass (11 new: WAV round-trip and quantisation, header
  rejection, trim with pad, fades, normalise, speed, processing order, duration
  and chords per tempo/bars, every style audible, seed determinism, parameter
  clamping).
- **`node scripts/dev/music-e2e.cjs` → 15/15** on a real studio with a throwaway
  root: generate (8 s at 120 BPM / 4 bars), download and decode the served WAV
  (24 kHz, peak 0.85), process at 2× (4 s), list both, delete one and confirm its
  URL now returns 404.
- Frontend production build passes; bundle contains the Music Studio strings.

## [1.15.0] — 2026-12-07

### Terminal

- **Command history survives reloads** (last 50 commands, `localStorage`), with
  ↑/↓ recall as before.
- **Ctrl+C stops the running command, Ctrl+L clears** the screen.
- **Copy** button copies the whole transcript; the input keeps focus after each
  command so you can type the next one immediately.
- Colour escape codes are stripped from streamed output, which used to render as
  literal `[0;32m` noise; live output and screen history are capped (200 k chars
  / 2000 lines) so long builds cannot freeze the tab.
- Each command reports its duration next to the exit code.

### Plugins

- **A real plugin pipeline**: `scripts/server/plugins.cjs` validates manifests,
  reports every folder that fails to load (missing/invalid `plugin.json`,
  duplicate keys) and exposes it as `errors` from `GET /api/plugins` — the tab
  shows a red banner instead of silently skipping them.
- **Create a plugin from the UI** (`POST /api/plugins/scaffold`): writes
  `plugins/<key>/plugin.json`, `run.cjs` and `README.md` with a working starter
  script, refuses overwrites and invalid keys.
- **Run with a payload**: each plugin card has a JSON payload field, shows the
  returned JSON and how long the run took; cards also show folder, version,
  author and whether `run.cjs` exists.

### Verified

- **112 unit tests** pass (6 new plugin tests: slugify, manifest loading, broken
  and duplicate manifests, saved toggles, scaffold).
- **`node scripts/dev/plugins-e2e.cjs` passes 12/12** against a real studio with a
  throwaway root: load, scaffold three files, run with `{"x":42}` and read it
  back, refuse overwrite, validate the key, report two broken folders, refuse a
  duplicate key, persist a toggle.
- Frontend production build passes.

## [1.14.0] — 2026-12-07

### Added

- **Loop modes for local animation**: `Forward`, `Ping-pong` (plays 1 → N → 1,
  seamless, no extra renders) and `Crossfade` (blends the last frames back into
  the first, 2–12 fade frames).
- **Motion smoothing**: 0–3 blended frames between each rendered frame, computed
  locally in milliseconds, so 8 rendered frames can play as 36 smooth ones.
- Presets now carry their loop and smoothing settings, and the local card shows
  the **played** frame count and duration before you render anything.
- Pure helpers in `scripts/server/video-frames.cjs` (`buildFramePlan`,
  `blendFrames`, `renderFrames`) and `scripts/server/video-gif.cjs` (`encodeGif`).

### Fixed

- **Every local GIF larger than ~255 compressed bytes was invalid.** The encoder
  wrote the whole LZW stream as a single image-data sub-block (GIF allows 255
  bytes max), omitted the LZW minimum-code-size byte, packed the dictionary codes
  at 12 bits too early, and grew the code width one entry too soon. The spread
  also risked a stack overflow on big frames. `Chromium`'s `ImageDecoder` rejected
  the old output with “Unexpected end of image”; it now decodes a 40-frame
  512×512 ping-pong animation with 120 ms delays.

### Verified

- **106 unit tests** pass (9 frame-plan tests, 5 GIF tests including an
  independent LZW round-trip and a 128×128 noise frame that forces dictionary
  growth and resets).
- A real 40-frame 512×512 GIF built from the plan was decoded in Chromium:
  `frameCount: 40`, `512×512`, `duration: 120000 µs` on every sampled frame.
- Frontend production build passes.
- Not verified: no local image model was loaded here, so the SD → GIF path was
  exercised with synthetic frames rather than rendered images.

## [1.13.0] — 2026-12-07

### Added

- **Model server settings in the UI**: Code Agent → **Model server** sets the
  base URL, model and optional API key for Ollama/LM Studio/any OpenAI-compatible
  server, without environment variables. Shows the effective backend
  (env > settings > studio model) and resets with **Use studio model**.
- `GET/POST /api/agent/settings`, backed by `scripts/server/agent-llm.cjs`:
  URL validation (http/https only), atomic writes to
  `app/config/agent-llm.json`, masked key in every response (`apiKeySet` + last
  four characters), blank key keeps the saved one, `clearApiKey` removes it.

### Verified

- **92 unit tests** pass (5 new for URL normalisation, key retention/clearing,
  corrupt config files, masking and backend precedence).
- **24 end-to-end checks** against two real studio processes: env-based backend,
  reviewed pause/approve/write, explorer, sandbox rejection, then a studio with
  no env where the settings API is used end to end (invalid URL → 400, masked
  key, agent answering, reset).

## [1.12.0] — 2026-12-07

### Added

- **The Code Agent can use any OpenAI-compatible server** — Ollama, LM Studio, a
  remote llama-server, vLLM — via `STUDIO_AGENT_LLM_URL`, with optional
  `STUDIO_AGENT_LLM_MODEL` and `STUDIO_AGENT_LLM_KEY`. `/api/agent/tools`
  reports `llm.source`, and the agent works without a GGUF loaded in the studio.
- **End-to-end test script** `scripts/dev/agent-e2e.cjs` (`npm run test:agent-e2e`):
  spawns a fake OpenAI server and a real studio, then checks the reviewed pause,
  approval, file write, direct write, explorer listing/preview and sandbox
  rejection over HTTP.

### Verified

- The e2e script passes **15/15** checks against a real studio process
  (`/api/version` 1.12.0, external model, await → approve → file written,
  explorer, `../..` → 400).
- 87 unit tests still pass.

## [1.11.0] — 2026-12-07

### Added

- **Local video presets and clearer controls.** Six presets (Draft, Smooth loop,
  Cinematic wide, Portrait motion, Anime loop, Detailed) set frames, FPS, size,
  steps and negatives. The local settings moved out of the provider panel into a
  permanent “Local animation” card with sliders, a live duration readout
  (`frames / fps`), a size picker, seed and estimated render time.
- **File explorer in the Code Agent**: read-only workspace browser with
  folder-first listing, parent navigation, sizes, hidden build folders, and a
  text preview (200 KB cap, binaries refused). “Ask the agent” prefills a
  question about the open file. Backed by `GET /api/agent/sessions/:id/files`
  and `/file`, both sandboxed to the session workspace.

### Verified

- 87 tests pass (2 new: folder listing order/hidden folders/parent, preview cap
  and binary refusal).
- Live against a 1.11.0 server: root listing (18 entries), `package.json`
  preview, and `path=../..` rejected with 400 “escapes the workspace”.
- Frontend production build passes.

## [1.10.0] — 2026-12-07

### Added

- **Interactive review in the terminal**: `studio agent --review` asks before
  every write, edit and command — `y` applies, `n` rejects and lets the model
  adapt, `a` allows the rest of the session, `q` stops without applying. Without
  a TTY the diff is printed and the command exits 1 (use `--yes` in scripts).

### Verified

- 85 tests pass (4 new: yes/always/reject/quit answers, including the
  `allowSession` payload the server receives).

## [1.9.0] — 2026-12-07

### Added

- **Review mode for the Code Agent** (default for new sessions): writes, edits
  and shell commands pause the run and show a diff or the command line. Approve,
  allow for the rest of the session, or reject — a rejection goes back to the
  model as a tool result so it can adapt. Pending approvals expire after five
  minutes as a rejection, and stopping a session while it waits leaves files
  untouched.
- `POST /api/agent/sessions/:id/approve` with `{ approved, allowSession }`, and
  `pending` / `requireApproval` in the session payload.
- `studio agent --yes` approves pending changes automatically; without it a
  reviewed session prints the diff and exits 1 with the session id.

### Verified

- 81 tests pass (7 new: pause + reject + approve, stop while awaiting, diff
  previews that do not touch the file, CLI approval-needed and `--yes` flows).

## [1.8.1] — 2026-12-07

### Fixed

- **`studio agent` no longer talks to the wrong studio.** With several copies
  running (an old test build on port 1441 was the real case), the command found
  the first listener and failed with `Unknown API endpoint`. It now probes every
  studio on the port range, prefers the one serving this data folder, skips
  builds without `/api/agent/*`, and otherwise explains that the studio is older
  and suggests `studio update apply` or `--port`.
- The CLI’s studio probe is now reusable (`probeStudio`, `listRunningStudios`),
  and `findRunningStudio` accepts a data folder to prefer.

### Verified

- 75 tests pass, including the friendly-error path.
- Live from an extracted 1.8.1 bundle: with only the old studio on 1441 the
  command prints the version hint and exits 1; with `--port 3000` it lists
  sessions and exits 0.

## [1.8.0] — 2026-12-07

### Added

- **`studio agent` command**: run the built-in Code Agent from a terminal against
  a running studio — `--workspace`, `--allow-commands`, `--session`, `--timeout`,
  `--list` and `--json`. Tool calls stream as they happen; exit codes separate
  “finished” (0), model/studio/error/timeout (1) and usage errors (2).
- **Diffs in tool results**: `write_file` and `edit_file` now return a compact
  `---/+++/−/+` hunk, shown in the transcript with green/red lines when expanded.
- **Agent transcripts persist** to `app/config/agent-sessions.json` (last 10,
  capped at 40 messages/steps each). They reload idle on start, can be resumed
  with `--session <id>`, and a deleted session is removed from the file.

### Verified

- 74 tests pass (13 new: agent CLI flow with an injected HTTP client, timeout
  and stop, diff formatting, persistence round-trip, corrupt store handling).
- `studio agent --list` and `studio agent "..."` exercise the real running
  studio; without a loaded model the command exits 1 with the expected message.

## [1.7.0] — 2026-12-07

### Added

- **Studio Code Agent**, a built-in coding agent driven by the local GGUF model.
  It reads, writes and edits files, searches the project, runs shell commands,
  fetches pages and searches the web inside a workspace folder you choose.
  Every path is sandboxed to that folder (including symlink escapes), shell
  commands are opt-in per session, destructive commands are always blocked, and
  outputs are capped so a huge file cannot flood the model. The transcript shows
  each tool call with its output. See [docs/AGENT.md](docs/AGENT.md).
- **Image style presets** in the generator: 12 styles (portrait, cinematic,
  anime, concept art, product shot, landscape, dark fantasy, watercolour, pixel
  art, 3D render, cyberpunk, line art) that append style words and propose
  steps, CFG and size without replacing the prompt you wrote.
- **macOS executables** in releases: `PortableAIStudio-macos-arm64` and
  `PortableAIStudio-macos-x64`, built by `pkg` from the same Linux runner as the
  Windows and Linux builds. `docs/EXE.md` covers first launch and Gatekeeper.

### Verified

- 61 tests pass (14 new for the agent: path sandbox, command policy, tool loop,
  stop, reset, malformed model output).
- The HTTP routes were exercised against a running server: session create,
  invalid workspace (400), message without a loaded model (409), delete.
- Both macOS binaries were built and checked as Mach-O 64-bit arm64 / x86_64.
  They were not executed — this project has no Mac host — and are unsigned.

## [1.6.2] — 2026-12-07

### Fixed

- **The first run after a bundle update still served the previous version.** The
  launcher copied the new `scripts/` and `app/dist/` over the old ones, but the
  running process had already loaded the old version, updater and server
  modules, so `/api/version` (and the sidebar) reported the old build until a
  second restart. After applying a staged bundle the launcher now re-execs
  itself once, marked with `STUDIO_UPDATED_AT`, so the freshly installed files
  are what actually runs. Verified by upgrading 1.6.0 → 1.6.1 → 1.6.2 through
  the public release assets, then by staging a 1.6.3 bundle with the 1.6.2
  launcher: it installed, logged *Restarting with the updated files…* and the
  restarted process served `/api/version` 1.6.3 immediately. Note that an update
  applied by 1.6.0/1.6.1 still needs one extra start, because those versions do
  not contain this launcher change.
- **`studio … | head` crashed with an EPIPE stack trace.** The CLI now exits
  quietly when its output pipe closes, as shell tools expect.

## [1.6.1] — 2026-12-07

### Fixed

- **The release workflow attached every bundle kept in `dist-release/`.** The
  upload step now derives the version from the release tag and attaches only
  `PortableAIStudio-<version>.tar.gz`, so an old 1.5.0 archive can no longer be
  published on a 1.6.x release. The checksum step verifies that exact file
  exists first, and a test now fails if the wildcard comes back.

## [1.6.0] — 2026-12-07

### Added

- **Continuous integration** (`.github/workflows/ci.yml`): every push to `main`
  and every pull request runs the full test suite, builds the frontend, builds
  the portable bundle and lists it — so a broken module, JSX error or packaging
  regression fails the commit instead of the release.
- **Release workflow** (`.github/workflows/release.yml`): publishing a release
  (or running it manually with a tag) builds the bundle, the Windows executable
  and the Linux executable on the tagged source, writes `SHA256SUMS.txt` and
  attaches all four files to the release.
- **The updater now prefers real release assets.** The check reads the release
  `assets` list and uses the CI-built `PortableAIStudio-<version>.tar.gz`,
  `PortableAIStudio-win-x64.exe` or `PortableAIStudio-linux-x64` when present,
  falling back to the copies committed on the tag (`source: "raw"`) otherwise.
  CI-published Linux executables therefore become auto-updatable too; without an
  asset the Linux build still points at the portable bundle.
- **The sidebar shows the running studio version**, so a screenshot or bug
  report always names the exact build.

### Verified

- 46 tests pass, including release-asset preference, the raw fallback and the
  two workflow files (expected commands and artifacts).
- Both workflow files parse as YAML and are linted by the test suite; the
  release upload step names the exact assets the updater looks for.

## [1.5.0] — 2026-12-07

### Added

- **Auto-update.** Settings → *Updates & Version* checks GitHub for a newer
  release, shows its notes and a *Download & install* button; `studio update
  check|apply|status` does the same from a terminal, and the new
  `/api/version`, `/api/update/check`, `/api/update/apply` and
  `/api/update/status` endpoints expose it to scripts.
  - Versions are compared numerically (`1.10.0` > `1.9.9`), never as strings.
  - Downloads are verified before staging: the bundle must contain the server,
    the launcher and the built UI, and the executable must be a PE/ELF file of
    at least 5 MB.
  - The update is staged in `app/updates/<version>/` with a `pending.json`
    marker and installed by the launcher on the next start. Only program files
    are replaced (`scripts/`, `app/dist/`, `docs/`, `plugins/`, `tools/`,
    launchers); models, outputs, chats, settings and backends are never touched.
  - The Windows executable swaps itself after the studio exits and restarts
    automatically (detached `cmd` helper that waits for the file lock).
  - Linux/macOS single executables cannot self-replace; they are told to use
    the portable bundle, and the check still links the release page.
- **Portable bundle: one `.tar.gz` per release.** `npm run build:release`
  collects the server, the prebuilt UI, the plugins, the docs, the Python tools
  and the `studio` launchers into `dist-release/PortableAIStudio-<version>.tar.gz`
  (about 0.5 MB, 110 files), validates it (required files, entry count, archive
  readable) and prints its SHA-256.
- **Command-line mode.** The same executable and the bundle understand
  `serve`, `status`, `models`, `update`, `version`, `where` and `help`, with
  `--json`, `--port`, `--no-browser` and `--kind`. `status` exits `1` when
  nothing is running and unknown commands exit `2`, so both are script-safe.
- **New verified model families** in the abliterated library (9 sizes, 36 GGUF
  files, every repository, filename and byte size checked against the Hugging
  Face API): **Qwen 2.5 Coder** 7B/14B/32B, **Llama 3.2 3B** and **Llama 3.1
  8B**, **Gemma 3** 4B/12B/27B and **DeepSeek R1 Distill 7B** (reasoning).
  They join the existing size picker, quantization selector and batch queue.
- **Python tools** (`tools/python/`): `studio_report.py` prints a full
  inventory (versions, models, media, backends, free space, `--json`) and
  `hf_download.py` downloads Hugging Face files with HTTP `Range` resume and an
  optional `HF_TOKEN` for gated repositories.
- `scripts/shared/tar.cjs` — a dependency-free ustar/gzip writer and reader,
  used both to build the release bundle and to read it during an update. It
  refuses absolute paths, `..` traversal, drive letters and oversized archives.
- `docs/CLI.md` documents the bundle, every command, the data layout, the
  update flow and the Python helpers.

### Fixed

- **Running the launcher from source used the Node.js install folder as its
  data folder.** The launcher now derives the project folder from its own path
  when it is not packaged, so `node scripts/exe/entry.cjs` keeps models and
  outputs inside the project instead of writing beside the `node` binary.
- The launcher's read-only detection now returns the real fallback folder
  (`appDataRoot`), and `--port` / `--no-browser` parsing is shared by the server
  mode and every CLI command instead of being duplicated.

### Verified

- 27 existing tests plus 18 new ones (auto-updater, tar safety, staging,
  bundle apply, CLI and manifest consistency) pass.
- The Linux executable was run from an empty folder again after the rewrite:
  UI and API answer, a second launch reuses the instance, staged updates apply
  at startup and the CLI commands work from the packaged binary.
- The `.tar.gz` bundle was extracted into a clean folder and launched with
  `./studio serve`: the UI, the API and the CLI all answer.

## [1.4.0] — 2026-12-07

### Added

- **The studio ships as one executable.** `npm run build:exe` bundles the Node
  server and the built web UI into a single file with `pkg`:
  `PortableAIStudio-win-x64.exe` (~39 MB) and `PortableAIStudio-linux-x64`
  (~47 MB) in `dist-exe/`.
  - Launching it creates `app/` (models, outputs, chats, config) **next to the
    executable**, so the whole studio travels on a USB stick; nothing is
    written to the registry or AppData.
  - The launcher picks the first free port from 1420, detects an already
    running studio and just opens it instead of starting a second server,
    opens the default browser once the server answers, supports
    `--port <n>`, `--no-browser` / `STUDIO_NO_BROWSER=1`, and falls back to the
    user's app-data folder when the exe sits in a read-only location
    (`STUDIO_ROOT` overrides the data folder explicitly).
  - `scripts/build-exe.cjs` validates every artifact (magic bytes `MZ`/`ELF`,
    minimum size) and supports `win-x64`, `win-arm64`, `linux-x64`,
    `linux-arm64` and macOS targets, plus `--skip-build`.
  - The server now separates its writable root from the embedded frontend, so
    packaged data stays portable while the UI is served from inside the
    binary.
- `docs/EXE.md` documents first launch, the data layout, build targets and the
  limitations (unsigned binaries, backends and weights downloaded on demand).

### Verified

- The packaged Linux executable was run from an empty folder: it created its
  data folders beside itself, served the embedded UI (`/` and hashed JS asset,
  `200`), answered the API (`/api/models`, `/api/backup/info`, `/api/plugins`,
  `/api/tts/status`, `/api/llm/models`, `/api/server/status`), detected a second
  launch, and moved its data to the app-data folder when started from a
  read-only directory.
- The Windows artifact is cross-built and checked as a 64-bit PE executable;
  it is not executed in this environment.

## [1.3.0] — 2026-12-07

### Added

- **Qwen abliterated sizes join the batch download queue.** Every size card in
  Model Manager → Text Models has an _Add to batch download_ checkbox, and
  **Select all sizes** queues the whole library in one press. Selected sizes use
  the same parallel downloader as the rest of the library (up to 3 files at
  once, live per-file progress, one stop button for the whole queue) and land in
  `app/llm-models/` like any other text model.
- **One quantization for every size.** A _Set every size to_ selector applies
  Q4_K_M, Q5_K_M, Q6_K or Q8_0 across all sizes that publish it, so a batch can
  be downloaded at a consistent quality. A size already queued follows the new
  quantization instead of silently dropping out of the selection.
- The quantization dropdown marks files that are already downloaded with
  `· on disk`, and the batch selection bar counts library models and Qwen sizes
  together.

### Fixed

- The batch queue no longer queues the same file twice when a model is selected
  in the library and in the Qwen library, so a shared filename cannot be
  reported as finished without being downloaded.
- A single Qwen download can no longer start while a batch is running.

## [1.2.0] — 2026-12-07

### Added

- **Qwen abliterated model library** (Model Manager → Text Models): 35 verified
  GGUF files across two families and nine sizes.
  - **Qwen 2.5 abliterated** — 3B, 7B, 14B, 32B.
  - **Qwen 3 abliterated** — 4B, 8B, 14B, 30B-A3B (mixture-of-experts) and 32B.
  - A **quantization selector per size** (Q4_K_M, Q5_K_M, Q6_K, Q8_0 where
    published) that updates the file size, the quality/size trade-off note and
    the RAM/VRAM guidance live, and remembers your choice for each size.
  - Every repository, filename and byte size was checked against the Hugging
    Face API, and all 35 download URLs answer `200`, so a download never starts
    on a missing or renamed file.
  - Each card shows the exact GGUF filename, an _already downloaded_ state, live
    progress and speed, and a link to the model page.
- `app/frontend/src/data/abliteratedModels.js` — the catalog plus
  `downloadForVariant()` / `defaultVariantForSize()` helpers.

### Fixed

- Model downloads reject any filename that is not `.gguf`, `.safetensors`,
  `.ckpt` or `.bin`, and refuse path separators.
- A web page returned with HTTP 200 (HTML/JSON error page, gated repository) is
  now rejected with a readable message instead of being written as a `.gguf`,
  and the partial file is deleted.
- Free disk space is checked before a download starts; the error names the
  required and available sizes.
- A failed or cancelled download can no longer leave the progress state stuck
  (it recovers from a dead stream or a restart), and `POST /api/download-model`
  returns the real error instead of a misleading `ok: true`.

### Improved

- README and `docs/MODELS.md` document the Qwen library, every quantization size
  and how to choose one for a machine.
- 7 new automated tests validate the catalog (unique filenames, repositories,
  quantization order, download URLs, RAM guidance) — 21 tests total.

## [1.1.0] — 2026-12-07

### Added

- **Backup & Restore** (Settings → Backup & Restore). Export the studio as a
  single portable `.tar.gz` archive and restore it on any machine.
  - Two scopes: **Settings only** (settings, plugins, model history, chat
    conversations) and **Settings + generated media** (adds images,
    transcriptions, TTS audio and videos). Model weights and backend binaries
    are never archived, so backups stay small.
  - Every archive carries a manifest (format, version, scope, creation date,
    file count, skipped files).
  - Restore shows a preview of the archive (date, scope, file count, areas)
    before anything is written, and asks for confirmation.
  - Restore is sandboxed to the workspace data folders: absolute paths, `..`
    traversal, symlinks and non-workspace paths are ignored.
  - Corrupted, truncated and foreign archives are rejected with a readable
    message instead of a raw zlib error.
  - New API: `GET /api/backup/info`, `GET /api/backup/export?scope=`,
    `POST /api/backup/import[?dryRun=1]`.
- **Command palette** — press **Ctrl/Cmd + K** (or the search button in the
  status bar) to jump to any tab or run quick actions (toggle sidebar, toggle
  theme, open backups, stop the local server). Arrow keys navigate, Enter runs,
  Escape closes.
- **Global shortcuts** — **Ctrl/Cmd + B** toggles the sidebar, **Ctrl/Cmd +
  Shift + L** switches light/dark.
- **Error boundary** — a rendering error in any tab now shows a recovery screen
  with the error, its component stack, a copy button and “Reload studio”
  instead of a blank page.
- **Remembered tab** — the studio reopens on the tab you were last using.

### Fixed

- **Server** no longer hangs or dies on an unexpected handler exception: every
  request is wrapped and answers `500` instead of leaving the browser waiting.
- **Image proxy** no longer crashes with `ERR_HTTP_HEADERS_SENT` when the
  upstream fails after streaming has started.
- **`POST /api/plugins`** validates its payload instead of writing a corrupted
  `plugins.json` (`400` with a clear message).
- **`POST /api/download-model`** validates the URL and refuses non-HTTP schemes.
- **Gallery** distinguishes a failed load from an empty gallery, with a retry
  banner; the lightbox no longer closes when clicking Download or the image,
  can be dismissed with Escape, and thumbnails are keyboard accessible.
- **Server tab** keeps “Clear view” cleared across the 2.5 s polling instead of
  restoring the logs, reports an unreachable server instead of staying silent,
  and no longer shows two buttons that do the same thing.
- **Install** and **Video** tabs no longer flash “requires the local server” on
  first paint, and a failed status load shows an error card with a retry rather
  than an endless “Loading…”.
- **Video tab** lists failed tasks with their error instead of silently dropping
  them; invalid dates and missing media URLs no longer break the layout.
- **Dialogs** can be dismissed with Escape or a click on the backdrop, and take
  focus when they open.

### Improved

- Visible keyboard focus on every interactive element, including the custom
  Material-style buttons, plus full support for `prefers-reduced-motion`.
- Backup exports are capped at 512 MB with an actionable message, and partial
  downloads (`.part`, `.tmp`) are excluded from archives.
- 5 new automated tests cover backup/restore round-trips, scope separation,
  dry runs, path-traversal rejection and corrupted archives.

## [0.1.0] — 2026-11-27

- Initial import: portable local AI studio for Stable Diffusion, llama.cpp,
  Whisper and Kokoro TTS, with model manager, gallery, plugins, AI agents,
  server/terminal tabs, video generation and multi-language voices.
