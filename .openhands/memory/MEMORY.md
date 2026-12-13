# Project memory — remove-photo-bg

Browser-first background remover (BiRefNet_lite via onnxruntime-web in a classic Web
Worker; pixels never leave the device). Follow `MVP_OPENHANDS.md`; `PHASE*_REPORT.md` +
dated logs (`2026-11-*.md`) hold detail; this index is the durable summary. Budget $0.

**Status:** phases 1-8 done (one-page app, single model `qmix-cut-512` ≈58 MB sha256
`10f1cf12…12bc26`, GPU gate, studio overlay, flat-terminal console). WebGPU hardware
tests were postponed (no GPU in sandbox) — now scriptable on Colab, see below.
**Deploy flow:** `main` does NOT deploy alone: `main`→`staging`→`production`, each a
separate PR whose SOURCE is the literal `main` branch (`.github/workflows/branch-flow-guard.yml`).
Keep `staging`/`production` synced after each `main` merge. CI gates = `static-checks` +
`wasm-smoke`; the Cloudflare Pages check is pre-existing noise.

## Architecture invariants
- **One inference impl:** `public/inference-worker.js` (classic UMD via
  `importScripts('/wasm/ort.wasm.min.js')`). `single-inference-worker.test.ts` fails the
  build if a second `InferenceSession.create` appears. `main.ts` is app entry + smoke harness.
- **Page is ONE file** `index.html`; studio is a full-page overlay (tabs Input→Processing→
  Result + Compare + Library, `studio-view.ts`); compare slider `src/features/compare-slider.ts`.
- **CSP** source = `vercel.json` (deployed, static) + `scripts/write-headers.mjs` (dev/preview
  + `dist/_headers`; needs `script-src 'self' 'wasm-unsafe-eval'` + `style-src 'unsafe-inline'`).
  Enabling analytics requires hand-adding the Worker origin to `connect-src` in `vercel.json`.
- **Persistence = service worker + Cache API** (`public/sw.js`), cache-first `/models/*` +
  `/wasm/*`; bump `CACHE_VERSION` to invalidate. A missing artifact returns `index.html`
  (HTTP 200), never 404 — the SW must not cache an HTML fallback.
- **Never `await` a startup step unbounded** (worker error handlers, 15 s watchdog, 8 s
  "script did not run", SW claim race). Symptom = frozen "Starting…" with empty log.
- **GPU gate = `classifyGpuAdapter()`** (`provider-gate.ts`): denies software renderers
  (`llvmpipe`/`swiftshader`/`software`/`microsoft basic`), known-slow (`adreno-6`, `intel
  gen-9`, `hd graphics 500/600`), adapters without `shader-f16`, and
  `maxStorageBufferBindingSize < 1 GiB`. `?provider=webgpu` is a HARD force with NO WASM
  fallback; a UI-selected webgpu does fall back. Mid-run GPU abort restarts on a FRESH
  worker (`provider-restart` msg, `restartOnFreshWorker()`, PR #124).
- **Mask quality:** letterbox preprocessing replicates content edge pixels into the border
  (flat black floods the mask — PR #75/#76); flooded-frame masks are recovered by
  `mask-recovery.ts` (border-seeded flood fill, trigger fg>0.75 & border>0.7 — PR #83).
- **Preprocess/postprocess:** `image-preprocess.ts` (`letterboxRect`, `replicateEdges`),
  `mask-postprocess.ts` (`cropLetterboxMask`). `no-upload-path.test.ts` proves no app-level
  upload path; it exempts only `src/features/analytics/`, separately asserted image-free.
- **Persisted prefs:** provider + mask-adjust + export-format only. Metered preflight
  (`network-preflight.ts`) warns only on positive metered evidence; do NOT gate on
  `navigator.webdriver`. Chrome Android omits `connection.type` → a mobile device with no
  positive Wi-Fi signal counts as metered (must handle `effectiveType:'4g'`).

## Environment quirks (expensive to rediscover)
- **No GPU / no WebGPU in this sandbox** (`/dev/dri` absent). All in-browser numbers are
  WASM (~3.5-5 s/image). Chromium at `/usr/bin/chromium` (`CHROME_BIN`); node v24.
- **`node_modules` not committed** → `npm ci` first. Model is gitignored →
  `npm run fetch-models` (needed before browser tests or any model script, or the SPA
  fallback serves HTML and an error toast covers the page). CPU ORT WASM **is** committed.
- **Run harnesses from the repo ROOT** — `node /tmp/x.mjs` can't resolve `puppeteer-core`,
  and `scripts/distill/select.py` shadows the stdlib `select` that numpy/PIL import.
- **Python scripts:** no venv/`requirements.txt`. Fresh checkout has NO numpy →
  `python3 -m pip install pillow numpy onnxruntime` (lands in `~/.local`). Always run from
  repo root. npm wrappers (`eval:analyze`/`eval:set`/`eval:benchmark`) already do.
- **Vision:** default profile is not vision-capable and all `inspect_image_with_vision`
  profiles fail. Read attached images locally — full recipe in the committed `AGENTS.md`
  (base64 from `/workspace/conversations/<id>/events/*.json`, then Pillow alpha stats /
  ASCII render / tesseract OCR; `pip install pillow numpy` + `sudo apt-get install tesseract-ocr`).
  **Correction: the event logs are really at `/var/openhands/conversations/<id>/events/`
  in this sandbox**, not `/workspace/conversations/`. Verify a claimed attachment by
  reading the user message event — a real one has a non-`text` content part.
- **Large files arrive via an HF Space PR, not chat attachments.** The model weights
  Space is `Octoborg/remove-photo-bg`; a 189 MB `eval-results.zip` came through its
  PR #1. List PRs `GET /api/spaces/<owner>/<repo>/discussions`, tree
  `/tree/refs%2Fpr%2F1?recursive=true`, download
  `/spaces/<owner>/<repo>/resolve/refs%2Fpr%2F1/<path>` (`$HUGGINGFACE_API_TOKEN`).
- **Work hosts proxy 12000/12001** (not 5173) → `vite --port 12000 --strictPort`; host IDs
  change per session.

## GitHub API / git gotchas
- `default_create_pr` opens **drafts**; REST `PATCH {draft:false}` is a no-op and
  `POST /pulls/<n>/ready_for_review` 404s here → use GraphQL `markPullRequestReadyForReview`.
  `gh` CLI is unauthenticated; `$GITHUB_TOKEN` works for REST + GraphQL.
- **A merged PR's branch is NOT in `main`.** Re-fetch + check `pulls/<n>` `merged`/
  `mergeable_state` BEFORE pushing a follow-up; if merged, branch off `origin/main` and
  `cherry-pick`. Also **read `origin/main`, never the stale local `main` ref**, before
  deciding something is missing.
- Each promotion PR spawns its own `ci` run on the same SHA → `mergeable_state: unstable`
  until every duplicate finishes. `wasm-smoke` browser tests flake on some runners (metered
  scenarios wait up to 600 s); fix = `POST /actions/runs/<id>/rerun-failed-jobs`.
- **Edit `.ipynb` with targeted `sed`**, never `json.load`+`dump` (reindents whole file).

## Eval / benchmark (WASM path)
- **Recipe (sandbox, no GPU):** `npm ci && npm run fetch-models && npm run build` then
  `EVAL_PROGRESS_MS=2500 npm run eval:run -- --provider wasm --out eval-results/verify --only accessory`.
  Full run = 64 images × ~5 s. `eval-results/` is gitignored. Output: `outputs/<id>.png` +
  `report.json`; analyze with `npm run eval:analyze` / `eval:benchmark -- <run-dir>`.
- `run-eval.mjs` prints live progress (`withProgress`, `EVAL_PROGRESS_MS`, off with
  `--quiet`) and fails fast (~5 s) on a terminal app error. Read the app console's LAST
  `#consoleOutput .consoleLine` row, not the container `textContent` (rows are newline-less).
- **WebGPU only works where the GPU is** (uses the browser's LOCAL GPU — a tunnel can't
  help). `scripts/lib/gpu-browser.mjs` owns the launch profile; default stays CPU-only,
  `RUN_GPU=1` adds the Vulkan/WebGPU flags. `scripts/colab-webgpu.sh` runs the whole Colab
  T4 job (install matching `libnvidia-gl-<major>` + `vulkan-tools` or Chrome falls back to
  **SwiftShader**). `assertHardwareGpu()` refuses software adapters.
- **Get results off a Codespace:** `scripts/codespace-download-results.sh [run-dir] [--serve]`
  (zips via python3 `shutil`; prints a `gh codespace cp` one-liner or serves a browser link).
- **Benchmark scoring:** `docs/accuracy-benchmark.md` is the spec; `scripts/eval/quality_metrics.py`
  + `accuracy-benchmark.py` (`npm run eval:benchmark -- <run-dir>`, `--self-test` in CI);
  `benchmark-checklist.py` (worksheet) emits the same 64 columns as `CHECKLIST_COLUMNS`.
  `images-test/` = the 64 raw eval images, failures prefixed `error-` (the "8/64" set).
  `artifacts/failed-inferences/` = the failure gallery (regenerate with
  `scripts/eval/build-failure-gallery.py`). Detail: `2026-11-15.md`.
- **Test env:** `vitest` includes `scripts/**/*.test.mjs`; Node 24 has `File`/`Blob` but not
  global `ImageData` (polyfilled in `src/test-setup.ts`). `getComputedStyle()` returns a LIVE
  object — read scalars immediately. Browser suite needs the model on disk.
- **UI convention:** sidebar prose hints live in each field's `.infoPanel` (revealed by its
  `.infoBubble`); `.hint` value badges are current-setting readouts and stay visible. Toggled
  elements must use the `hidden` ATTRIBUTE, never the Tailwind `hidden` class.

## Mask-failure taxonomy (verified 2026-11-18)
- **Two distinct failure classes, two detectors — don't mix them up.**
  `empty-output` (mask ≈ all zeros) → `classifyOutputAlpha` returns 'empty';
  `isSuspectRawMask` returns **FALSE** on it (all values <0.1 → tail=1.0). The
  `isSuspectRawMask`/`MIN_BIMODAL_TAIL` test catches only the NON-bimodal mid-range
  "ghost". `flooded-mask` (≈all ones) → `isFloodedMask` (fg>0.75 AND border>0.7).
- **The 5 failing eval images (detail in 2026-11-18.md):** hair-fur-07/08, complex-bg-05,
  thin-structure-04 are hard-zero `empty-output` (fp16 model & contrast-stretch do NOT fix).
  **`?tiles=2` does NOT recover thin-structure-04 — disproven 2026-11-19.** The earlier
  "recovers (fg 0.19 / max 0.996)" reading was a FALSE POSITIVE: 3 of 4 tiles return
  exactly 0.000 and the 4th FLOODS (fg 0.794, median 0.992). The stitched mask is that one
  tile's mask × its crossfade weight field (max abs err 0.00000, corr 1.00000) — it encodes
  TILE GEOMETRY, not image content. IoU vs the metal cutlery 0.11, keeps 13.5% of the dark
  tray bg, boundary gradient contrast 1.75 (real cut-outs 8.7–15.0). Never ship an
  "auto-retry with tiles when empty" — it converts a visible FAIL(empty) into an invisible
  garbage cut-out and fakes FAIL→REVIEW. All 4 are documented model limitations in
  `artifacts/failed-inferences/` failure-001..004 (with a `investigation` field).
  large-04 is `flooded-mask` where recovery IS
  accepted but refinement overwrote it — **FIXED (branch `fix/refine-recovered-mask`):
  `compositeAndRefine` now feeds the recovered full-res mask to `refineAndFinalize` when
  `recovered`, else the raw `croppedFloat`.** Then the recovery output was still speckle-
  dominated (78 / 267 components), so `despeckleRecoveredMask()` (drop 8-connected islands
  < 5e-4 of the image) runs in `recoverForegroundMask` AND again in `refineAndFinalize`
  (gated on `despeckleAfterRefine=recovered`, because refinement re-grows islands). Final
  64-image eval: PASS 15→15, FAIL 19→18, REVIEW 30→31; large-04 FAIL(gate)→PASS,
  ordinary-product-08 PASS→REVIEW (its old PASS was fake — 95.8% opaque = bg kept).
  Only those 2 images differ >1%. Decisive A/B test `?refine=off`.
- **Despeckle thresholds differ 25×:** app cleanup `minIslandArea` = 2e-5 of image
  (`refine-mask.ts`) but the benchmark's speckle gate counts islands < 5e-4. Use 5e-4 to
  satisfy the gate. Hole-filling is a no-op on these images (holes 1e-05).
- **large-04 / ordinary-product-08 are the SAME class** (both flooded: fg>0.75 & border>0.7),
  so no "image type" gate can separate them — only the recovered mask's coherence
  (largest-component share) differs. Don't build a type gate for this.
- **Tiling gotcha:** test via the real `planTiles(2)`+`TileStitcher` (`?tiles=2`), never
  plain non-overlapping quadrants — quadrants give false-positive per-tile maxima ~1.0 where
  the overlapping stitch is empty. **Even the real path can lie:** one flooded tile
  crossfaded against three empty ones yields a plausible-looking mask that is just the
  weight field. ALWAYS validate a tiled mask against the subject (IoU / boundary gradient
  contrast), never against `alpha_max` or `fg_frac` alone.
- **Gallery:** `artifacts/failed-inferences/` is committed (cases/ + manifest + summary);
  `scripts/eval/build-failure-gallery.py` regenerates it. Eval set is **64** images
  (OPTIMIZATION_REPORT cites a 62 subset).

## Studio UI (2026-11-21)
- **Editor tabs: `step` (one tab whose label follows Photo → Processing → Result),
  `bulk`, `library`.** The old input/processing/result/compare tabs are gone; `#panelInput`
  became `#stepInput`, and the before/after slider lives in the result view.
  `STUDIO_TABS`/`reduceStudio`/`stepPhase`/`stepTitle`/`tabEnabled` are pure in
  `studio-view.ts`; `renderStudioView` + `setStudioTab` in `main.ts`.
- **Background & export (`#exportBar.bottomBar`) sits inside `.studioTabBody`**, right of
  `#settingsSidebar`, and is shown automatically on the step result or when the Bulk tab
  has a cut-out. `updateExportBarVisibility`/`refreshExportActions` replace
  `setExportBarOpen`; the encoded data URL is cached per canvas + `resultRevision` + format
  + background because progress ticks re-render often. `#bottomBarCollapse` in the bar
  header toggles `data-collapsed` on `#exportBar` to hide/show `#bottomBarBody`; the old
  `#exportToggle` is gone.
- **Bulk download is one ZIP** (`zip.ts`: store-only writer + CRC-32, no dependency).
  `downloadAllBulk` encodes each cut-out, names entries from the actual data URL MIME
  (WebP fallback), de-dupes with `-2`, and downloads `background-removed-<n>-photos.zip`.
  Verified against Python `zipfile` (UTF-8 names + binary data intact).
- **Bulk** (`.bulk-batch.ts`, `BULK_LIMIT = 5`): photos process sequentially by swapping
  them through the normal single-image loader; `activeRunPromise` lets the batch await each
  run, and `protectedObjectUrl` keeps the step photo's URL alive. The batch pins the Bulk
  tab while running (`bulkTabPinned`), but a manual tab click releases it. `restoreStep()`
  restores the step pixels/state while keeping the user's current tab.
- **Library** now also receives every bulk cut-out (each source is added, the result fills
  its entry). `#librarySaveToggle` (`librarySavingEnabled`, persisted as
  `remove-bg:library-save`) stops new saves; `#libraryClear` drops all entries and revokes
  their URLs. Every re-process adds an entry (`session-library` `add-version`).
- **In-tab export bar layout:** `.studioTabBody > .bottomBar` must override the old
  `max-height: 38%` with `max-height: none`, and `#panelStep/#panelBulk/#panelLibrary`
  need `overflow-y: auto`. Otherwise the bar's own `overflow: hidden` clips the download
  link below the bar (at 800×600 its rect fell under the console, so a Puppeteer click hit
  the console and `download_initiated` never fired), and the 320px `#outputBox` paints over
  the bar. Browser suite: 97 checks pass after this.
- Engine info panels are viewport-fixed overlays (`positionInfoPanel` + `.infoPanel`), so
  opening one never reflows the sidebar; Escape/outside pointerdown closes them.
- **Bulk tab toolbar:** `.bulkToolbar` holds the select-all checkbox + `#bulkSelectionCount`
  ("N selected / M total", updated in `updateBulkToolbar`), and `.bulkActions` holds
  `#bulkPick` (add), `#bulkBgButton`, `#bulkDownloadBtn`, `#bulkDeleteSelected`. The old
  `#bulkCount` active/limit counter is gone. The empty state (`#bulkEmpty`) is the
  multi-photo figure (no plus badge since PR #171) with an `.emptyStateText` caption
  underneath; it is only visible while the queue is empty, so `#bulkPick` must stay for
  adding more photos.
- Result-editor compare slider uses `.resultCompare`; its `aspect-ratio` is set from the
  displayed canvas, and the checkerboard is scoped to `.compareStage` (not `#outputBox`).
- Console rests at **20%** (`grid-template-rows: minmax(0,1fr) minmax(0,var(--console-h,20%))`,
  `CONSOLE_MIN_FRACTION = 0.2`); the drag clamp is 20–50% with a 96px floor.
- Collapsed settings sidebar is **display:none** (no floating rail); the top-bar
  `#sidebarToggle` is the only way to reopen it. The console and engine controls belong
  to the step tab only: `tabHasEngineControls()` gates them, and `renderStudioView()`
  forces `setConsoleVisible(false)` + `setSidebarCollapsed(true)` and disables both
  top-bar toggles on Bulk/Library.
- Studio opening splash: `#studioSplash` is held 1s then faded 0.4s
  (`playStudioSplash`/`hideStudioSplash` in `main.ts`); text sheen + spinner are disabled
  under `prefers-reduced-motion`. It is `pointer-events:none`.
- Landing showcase rail is a **horizontal scrollable tablist**, now with **8** owner-supplied
  photos (perfume-bottle, golden-retriever, crystal-vase, road-bicycle, flower-bouquet,
  wristwatch, denim-jacket, coffee-machine), replacing the previous nine licensed examples.
  `showcasePanel--compact` caps the two 384 px-wide stages (perfume, retriever) at 20rem so
  they are not upscaled. Originals live at full resolution in `test-images/<name>.jpg` and
  are not deployed, so every sample button (`data-sample-url`, hero `sampleUrl`, palette)
  loads `./demo/<name>-before.webp` instead. `scripts/build-demo-assets.mjs` rebuilds all
  16 WebPs; provenance is in `public/demo/ATTRIBUTION.md` + `LANDING_PAGE_FACTS.md`.
- Verification loop for landing changes: `npm run lint && npm run typecheck && npm test &&
  npm run build`, then `node scripts/run-browser-tests.mjs` (spawns its own Vite on 4399,
  ~6 min, **161 checks**). Hero/showcase expectations in that script are hardcoded to the
  current slugs and panel count — update them whenever the demo set changes.
- Remote `main` moves fast (PR merges while you work): `git fetch origin main && git rebase
  origin/main` applied cleanly here; re-run the full verification afterwards.

## Studio tabs (2026-12-03: Photo only)
- The tab strip contains **only Photo**; `STUDIO_TABS` is `['step']`. The
  `#tabScene`, `#tabBulk`, `#tabLibrary`, `#tabSocial` and `#tabAutomation`
  buttons are gone, and `setStudioTab` ignores ids outside the strip. Their
  panels stay in the DOM hidden (`data-empty-tab="true"`) so the feature modules
  keep their element references; restore the button, the panel attribute and the
  `STUDIO_TABS` entry to bring one back. `PREVIEW_ONLY_TABS` is empty.
- `finishResult` now derives `lastResultAlpha` from the canvas when the worker
  returns no mask; retouch is gated on it, so this keeps the edit icon visible.
  The browser test waits for `#resultEditToggle` to be visible before asserting.
- Historical (pre-removal) details: the Scene, Bulk, Library and Social panels
  were live; their modules and docs remain in the repository.
- The Library tab was live: it listed the session's processed photos, its toolbar,
  kebab menu and grid all showed, and the empty state read "Photos you process
  will appear here." (no Coming soon badge).
- `src/features/social/` holds pure presets (`social-formats.ts`) and the live
  Social panel (`social-panel.ts`): a Photo/Scene source switch, platform select,
  step-3 per-size checkbox cards and ZIP export. The format dropdown is gone.
  Scene exports call `scenePanel.renderFrame(w, h)` so each size is composited at
  full resolution; the Scene option is disabled until a scene preview exists.
  No "coming soon" bar.
- `filename-prompt.ts` (`createFilenamePrompt(studioEl)`) is a modal returning a download
  base name; Escape cancels without closing the studio (the main document keydown guard
  checks every `.filenamePrompt`).
- The Scene drawer has "Use a background from my device" (PNG/JPG/WebP, session-only
  object URL). A custom background overrides the selected scene; choosing a gallery
  scene clears it.
- `selectScene` keeps the user's scale, fit and shadow settings and resets only the
  position offsets; changing a scene must not throw away a resize. The Scene tab now
  opens with **no sidebar and no tool active**; the library and tools are opt-in.
  A pointer/touch outside the tool sidebar never closes it (only the close button or
  Escape does), and the library/tools share one panel size. Sidebar resize commits on
  `pointerup`, `pointercancel` and `lostpointercapture`.
- `ScenePanel` exposes `hasScene()` and `renderFrame(width, height)` for the Social
  tab; `renderCount` resets when the cut-out changes so a stale scene canvas cannot
  be offered for a new photo.
- Full browser suite is now **153 checks** (`scripts/run-browser-tests.mjs`); it
  covers the scene initial state, outside-pointer dismissal and the Social source
  switch. Do not edit files while it runs: Vite HMR reloads the page and the
  scenario stalls with the studio closed.
- The Bulk empty state is a 5×5 slot grid (`#bulkEmptyPick` is the first cell) with a
  multi-plus glyph; the "Add 5 by 5 images" text is gone and `#bulkPick` uses the same
  glyph.
- The inference stage (`#stepProcessing`) has **no spinner**: the rotating ring bars
  (`.procSpinnerTrack/.procSpinnerArc`) and the square+circle scan glyph were removed
  in favour of a moving-light gradient on `.procStatusText`
  (`background-clip: text` + `procTextSheen`). `color` deliberately stays `#e2e8f0`
  because `scripts/run-browser-tests.mjs` reads computed `color` and requires a light
  ink in both themes; the gradient is painted via `-webkit-text-fill-color`.

## Photo result workspace (2026-12-03)
- `#stepResult` wraps `#photoWorkspace`: product column + `#photoSidebar` (right on
  desktop, in-flow bottom panel ≤639px). `#photoSidebarToggle` in the result bar and
  `#photoSidebarCollapse` toggle it; it is independent of the left engine sidebar.
- `#photoStageShell` is a grid of `#photoRulerLeft` / stage / `#photoRulerBottom`.
  `photo-rulers.ts` (pure, tested) picks nice pixel steps; `renderPhotoRulers()` in
  `main.ts` paints real product pixels, offsets ticks to the centred stage, and runs
  on result render, stage resize and the editor's live `onPreview`.
- Layers are exactly two rows (transparent background, product) with eye toggles only.
  The checkerboard is on `.photoLayerList`, never on a row. Visibility is
  `data-bg-visible`/`data-product-visible` on `.resultCompare`.
- Crop/resize are **inline**, not modals: `image-editor-dialog.ts` appends
  `#imageEditOverlay` to `.compareStage`, fields live in `#photoToolPanel` in the
  sidebar. The editor calls `stopPropagation` so product drag cannot steal the gesture.
- Result-bar `#processBtn` is gone; re-process is `#reprocessBtn` in engine controls.
  `#inputProcessBtn` remains for Library/Bulk opens with `autoProcess=false`.
- Retouch history is one `RetouchHistory` action stack (strokes + `cleanup`), so the
  auto-cleanup star is undoable/redoable like a brush stroke.
- Studio is **photo-only** (2026-12-03): `#panelScene`, `#panelBulk`, `#panelLibrary`,
  `#panelSocial` and `#panelAutomation` carry `data-empty-tab="true"`; CSS hides every
  direct child, so the tabs stay in the strip but open blank. `tabHasEngineControls()`
  is true only for `step`. Remove the attribute (and restore the tab's case) to bring a
  tab back. The browser suite was updated for the empty state.
- Verification after the photo-only change: `npm test` 826 pass; `npm run test:browser`
  141/141. CI run on `206f773` passed.

## Railway deployment (2026-12-13)
- Live at https://idea-intelligence-production.up.railway.app (project `idea-intelligence`,
  project id `e2879751-7c68-4c9e-9035-6d9e3731e2bb`, service `9b963e55-e365-4d84-909e-941a514a1b78`,
  env `production` `5d1cb980-a539-440c-a058-5fead583c1cb`, volume `3b302cf9-8856-49d7-b930-7f1ff49ec4ef`
  at `/data`, 500 MB). Workspace `2d221f89-a45c-4c51-bfc2-f11abbd791dd` ("octoborg-x's Projects"),
  HOBBY 30-day trial, no card.
- Deploy is `railway up` (upload snapshot), so the Railway service is NOT linked to GitHub.
- `RAILWAY_API_TOKEN` here is a workspace token (`rlwy_wksp_…`): `whoami`/`me` return
  "Not Authorized"; use GraphQL `{ apiToken { workspaces { id name } } }` instead.
- `npx @railway/cli` cannot fetch its binary in this sandbox (postinstall blocked); download
  `railway-v*-x86_64-unknown-linux-musl.tar.gz` from railwayapp/cli releases to ~/.local.
- Persistence: `store.loadState()`/`saveState()` in `server/store.ts` (atomic tmp+rename),
  gated on `STATE_FILE && !VERCEL`; `server.ts` loads at boot and saves on every mutating
  route, `server/agents.ts` saves at run creation, signal insert, clustering and run end.
- Railway injects PORT (container listens on 8080); `railway.json` sets NIXPACKS builder +
  `npm ci && npm run build` / `npm start` (Railpack is the default and honours it).
- UI hardening (2026-12-13, deploy `b9e75539`): reported "Settings won't load / tabs dead after a
  sweep" was NOT reproducible on the live bundle (Chrome/CDP, full sweep + tab switching, zero
  console errors; same for the pre-fix bundle). Shipped defensive fixes: `ErrorBoundary` around the
  active view (keyed by `view`), payload normalization in `loadWorkspace` (`normalizeSettings`,
  array/stat fallbacks), settings merged over `DEFAULT_SETTINGS` (memoized — a non-memoized
  `normalizeSettings` in the component body would loop via `useEffect([settings])`), SSE-error
  resync of `activeRun`, retry button when the first load fails, optional-field guards in run/
  opportunity/plan rendering. If it recurs, ask for the browser console error and the exact URL.
- `railway` CLI is not persisted in this sandbox: re-download
  `railway-v*-x86_64-unknown-linux-musl.tar.gz` from railwayapp/cli releases into `~/.local/railway`.
