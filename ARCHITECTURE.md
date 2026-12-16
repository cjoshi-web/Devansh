# Devansh — Modular Architecture

Devansh is organized by **feature module** so updating or adding a feature only touches its own folder instead of hunting through monolithic files.

## Folder Map

```text
├── index.html                        # Root HTML shell (loads /src/styles/main.css & /src/main.js)
├── server.ts                         # Thin Express server (lazy-loads Vite in dev)
├── public/                           # Static PWA assets (manifest, icons, sw.js)
├── libs/                             # Vendor script (lightweight-charts.js only)
├── data/                             # Runtime push subscription store (JSON files gitignored)
│
├── server/                           # Backend modules (Node / Express)
│   ├── config/
│   │   ├── constants.ts              # Port, ranges, validation regexes, upstream headers
│   │   └── symbolAliases.ts          # Symbol aliases & resolver
│   ├── services/
│   │   ├── marketData.ts             # Yahoo fetch, session phase, resampling, search
│   │   └── pushMonitor.ts            # Web Push subscriptions & background alert worker
│   └── routes/
│       ├── index.ts                  # Mounts all /api routers
│       ├── chart.routes.ts           # GET /api/chart
│       ├── search.routes.ts          # GET /api/search
│       └── push.routes.ts            # /api/push/*
│
└── src/                              # Frontend feature modules
    ├── main.js                       # App bootstrap (registry + auth gate + landing + terminal)
    ├── assets/images/                # Static editorial images
    │
    ├── core/                         # Shared cross-module utilities
    │   ├── ambient3dScene.js         # Three.js Obsidian-Gold 3D landing hero backdrop
    │   ├── api.js                    # Chart & symbol search API client
    │   ├── config.js                 # Storage keys, default chart settings, type predicates
    │   ├── format.js                 # Timestamp, line style, bar lookup, session filtering
    │   ├── icons.js                  # Inline SVG icon registry
    │   ├── moneyTreeScene.js         # Shared animated golden money tree canvas (landing + login)
    │   ├── motion3d.js               # Global 3D tilt, parallax, scroll-depth, and counters engine
    │   ├── registry.js               # Feature module lifecycle registry
    │   ├── timeframes.js             # Standard & custom timeframes, favorites
    │   └── webgl3d.js                # Shared Three.js PBR renderer, IBL, and safe loop helpers
    │
    ├── modules/                      # Self-contained feature folders
    │   ├── auth/                     # session.js (swap auth here), loginView.js, index.js
    │   ├── landing/                  # mockData, canvas, heroPreview, showcase, capabilities, index
    │   ├── chart/                    # engine.js (terminal runtime), chartTypes.js, index.js
    │   ├── chart3d/                  # Interactive Three.js 3D chart engine & terminal overlay module
    │   ├── ui/                       # controller.js, formatters.js, iconsMap.js, chartTypeMeta.js, index.js
    │   ├── indicators/               # registry.js, index.js, shared/, renko/, strategies/, overlays/, oscillators/
    │   ├── appearance/               # Themes, UI styles, candle styles, icon packs
    │   ├── drawing/                  # Auto-hide drawing toolbar & 9 measurement/risk tools
    │   ├── replay/                   # Bar replay backtesting controller
    │   ├── sessions/                 # Session lines, world zones, extended-hours overlay
    │   ├── notifications/            # Client alerts & Web Push manager
    │   └── pwa/                      # Service worker registration & install prompt
    │
    └── styles/                       # Modular CSS partials loaded in strict order by main.css
        ├── main.css                  # Single ordered @import entry point
        ├── base.css                  # Tokens, themes, reset, keyframes, .app-shell
        ├── topbar.css                # Command header & popovers
        ├── workspace.css             # Chart stage, floating legend, loading overlays
        ├── modals.css                # Modals, bottom sheets, indicator settings
        ├── scanners.css              # KIS, Renko MTF, Swing Highway, Red Bar Bias HUDs
        ├── mobile.css                # Mobile app shell & fullscreen mode
        ├── indicatorsPanel.css       # Indicators & strategies command panel
        ├── themes.css                # Appearance studio & UI surface aesthetics
        ├── tools.css                 # Drawing toolbar, multi-chart grid, bar replay
        ├── iconPacks.css             # 15 selectable icon packs
        ├── editors.css               # Fib retracement & text note editor modals
        ├── subpanes.css              # Oscillator sub-panes & real-time nav button
        ├── landing.css               # Public landing page styles
        ├── login.css                 # Split login page styles
        └── motion3d.css              # 3D tilt, parallax, depth reveals, and 3D chart HUD/dock
```

## Run Locally

Requires **Node.js 22+**.

```bash
npm install      # Install runtime + build dependencies
npm run dev      # Start dev server on http://localhost:3000
npm run build    # Build production bundle into dist/
npm start        # Run production server (set NODE_ENV=production)
npm run lint     # Type-check with TypeScript (tsc --noEmit)
```

## Common Tasks

- **Add a new feature module**: Create `src/modules/<name>/index.js` exporting a descriptor with `{ id, init?, onAuthenticated?, onLoggedOut? }` and register it in `src/main.js`.
- **Add a new indicator**: Add the file under `src/modules/indicators/<category>/` (`renko`, `strategies`, `overlays`, or `oscillators`), then import and append it to `AVAILABLE_INDICATORS` in `src/modules/indicators/registry.js`.
- **Upgrade authentication**: Edit only `src/modules/auth/session.js` (and `loginView.js` if adding fields like email/signup).
- **Add a backend endpoint**: Create `server/routes/<name>.routes.ts` and mount it in `server/routes/index.ts`.
- **Add a stylesheet partial**: Create `src/styles/<name>.css` and add `@import './<name>.css';` in `src/styles/main.css`.
