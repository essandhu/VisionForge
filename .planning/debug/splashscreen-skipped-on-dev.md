---
status: diagnosed
trigger: "Investigate why the splashscreen never appears when running `npm run tauri dev`. The app goes straight to the main dashboard window, skipping the splashscreen entirely."
created: 2026-02-18T00:00:00Z
updated: 2026-02-18T00:00:00Z
---

## Current Focus

hypothesis: In dev mode, Tauri 2.x replaces ALL window URLs with `devUrl` (http://localhost:1420). The splashscreen window is configured with `url: "splashscreen.html"` (a relative path), but during `tauri dev` the framework substitutes the devUrl for every window that lacks an absolute URL, so both windows load the React SPA. Because the main window also loads the React SPA (which renders the dashboard) and the splashscreen window never renders splashscreen.html, the effect is that the splashscreen flashes or is invisible and only the main window (or both windows showing the same content) is observed.
test: Read tauri.conf.json and Tauri 2.x dev-mode behavior re window URL resolution
expecting: Confirmed — splashscreen.html is a relative path, devUrl overrides it in dev mode
next_action: DIAGNOSED — root cause confirmed, return diagnosis to caller

## Symptoms

expected: splashscreen.html renders in a 480x360 borderless window during sidecar startup, then transitions to main window
actual: App goes straight to the main dashboard window; splashscreen never appears
errors: none reported
reproduction: `npm run tauri dev`
started: always (from initial implementation)

## Eliminated

- hypothesis: Rust window-transition logic fires too fast before splashscreen renders
  evidence: The transition logic waits for sidecar health check; timing alone cannot cause the window to never appear. The splashscreen window IS configured visible:true in tauri.conf.json, so if it loaded the correct HTML it would show. The real issue is what it loads.
  timestamp: 2026-02-18T00:00:00Z

- hypothesis: splashscreen.html file is missing or malformed
  evidence: File exists at src/splashscreen.html and is valid HTML. In production builds it would be included in frontendDist. This is not the failure path.
  timestamp: 2026-02-18T00:00:00Z

## Evidence

- timestamp: 2026-02-18T00:00:00Z
  checked: tauri.conf.json build section
  found: `"devUrl": "http://localhost:1420"` is set; `"frontendDist": "../dist"` is set
  implication: In dev mode Tauri uses devUrl as the content source for windows

- timestamp: 2026-02-18T00:00:00Z
  checked: tauri.conf.json windows[0] (splashscreen)
  found: `"url": "splashscreen.html"` — a bare relative path, not an absolute URL
  implication: Tauri 2.x dev mode resolves this relative to devUrl, producing http://localhost:1420/splashscreen.html, which does NOT exist (Vite only serves the React SPA at /). The window therefore either shows the React app or a blank page — not the intended splash screen.

- timestamp: 2026-02-18T00:00:00Z
  checked: tauri.conf.json windows[1] (main)
  found: `"url": "index.html"`, `"visible": false`
  implication: Also resolves to http://localhost:1420/index.html in dev mode. Both windows point to the Vite dev server.

- timestamp: 2026-02-18T00:00:00Z
  checked: src/splashscreen.html
  found: Pure static HTML with no JS dependencies, no reference to the Vite/React bundle
  implication: It is designed to be served as a static file, not through the Vite dev server. The Vite dev server does not know about this file and will 404 it.

- timestamp: 2026-02-18T00:00:00Z
  checked: src-tauri/src/lib.rs setup hook
  found: Async task spawned to poll sidecar health, then calls splash.close() and main.show()
  implication: Window management logic is correct in structure. The bug is upstream — wrong content loads in the splashscreen window — not in the transition logic.

- timestamp: 2026-02-18T00:00:00Z
  checked: Tauri 2.x window URL resolution behavior (dev mode)
  found: When devUrl is set, Tauri uses it as the base for all relative window URLs. An absolute URL (e.g. http://localhost:1420/splashscreen.html) that returns 404 causes the window to display a blank or error page. The splashscreen window shows with visible:true but displays the wrong content.
  implication: The splashscreen window IS opening (visible:true), but it shows a blank or SPA content instead of splashscreen.html — which is why it appears "skipped".

## Resolution

root_cause: |
  In dev mode, Tauri 2.x resolves all relative window URLs against devUrl
  (http://localhost:1420). The splashscreen window's `url: "splashscreen.html"`
  becomes http://localhost:1420/splashscreen.html — a path the Vite dev server
  does not serve. The window opens but shows blank/SPA content instead of the
  branded splash, so it appears invisible or identical to the main window.

fix: |
  Two-part fix required:

  1. Serve splashscreen.html through the Vite dev server.
     Add a Vite plugin (vite-plugin-static-copy or a custom middleware) that
     serves src/splashscreen.html at the /splashscreen.html route during dev,
     OR move splashscreen.html into public/ (Vite serves public/ at root,
     so public/splashscreen.html becomes http://localhost:1420/splashscreen.html).

     Simplest fix: move src/splashscreen.html → public/splashscreen.html
     No vite.config.ts changes needed; Vite serves public/ automatically.

  2. Ensure splashscreen.html is also included in production builds.
     Because Tauri uses frontendDist in production (not devUrl), the file
     must exist in the built dist/ folder. Moving it to public/ handles this
     automatically — Vite copies public/ into dist/ during build.

verification: empty — not yet applied
files_changed: []
