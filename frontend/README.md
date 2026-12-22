# JW Stairs Frontend

Vue.js 3 web UI for the JW Stairs LED stair controller. Provides a browser-based interface for controlling LED animations, managing scenes, and configuring lighting options.

## Tech Stack

| Technology | Purpose |
|------------|---------|
| [Vue.js 3](https://vuejs.org/) | UI framework (Composition API) |
| [Vite](https://vite.dev/) | Build tool and dev server |
| [Pinia](https://pinia.vuejs.org/) | State management |
| [Vue Router](https://router.vuejs.org/) | Client-side routing |
| [Playwright](https://playwright.dev/) | End-to-end testing |

## Project Structure

```
src/
├── App.vue            # Root component with header, nav, and router view
├── main.js            # Application entry point
├── assets/            # Static assets and global styles
├── router/            # Vue Router configuration (/, /scenes, /scenes/:id)
├── services/          # API service layer for backend communication
├── stores/            # Pinia stores (shows, scenes)
└── views/             # Page components
    ├── AnimationsView.vue    # Animation controls and show selection
    ├── ScenesView.vue        # Scene list and CRUD management
    └── SceneDetailView.vue   # Individual scene with frame details
```

## Views

| Route | Purpose |
|-------|---------|
| `/` | Browse built-in shows and saved scenes, set playback options, and turn off the LEDs. |
| `/scenes` | Create, rename, play, and delete saved scenes. |
| `/scenes/:id` | Inspect scene frames, delays, and LED color previews. |
| `/led-layout` | Simulate shows, calibrate strip endpoints, and export LED positions. |

The project README shows the desktop and phone layouts and walks through each workflow. [Using the web app](../README.md#using-the-web-app)

## Getting Started

### Prerequisites

- Node.js 26 LTS, supplied by the [repository dev container](../README.md#development-in-a-dev-container)

### Development

```bash
npm ci
npm run dev
```

The dev server starts at `http://localhost:5173`. To display the Vue DevTools overlay, start it with `npm run dev -- --mode devtools`.

### Production Build

```bash
npm run build
```

Built files are output to the `dist/` directory.

## E2E Testing

End-to-end tests use [Playwright](https://playwright.dev/) with Chromium.

```bash
# Install Playwright browsers (first time only)
npx playwright install --with-deps chromium

# Run all e2e tests
npm run test:e2e
```

Test files are located in the `e2e/` directory. The Playwright configuration (`playwright.config.js`) automatically starts the Vite dev server on port 5173 before running tests.

## API Integration

The Vite dev server proxies API requests to the backend at `http://localhost:5001`:

| Route | Backend Target |
|-------|---------------|
| `/shows` | `http://localhost:5001/shows` |
| `/scenes` | `http://localhost:5001/scenes` |
| `/animation` | `http://localhost:5001/animation` |

The `/scenes` proxy includes a bypass rule so that browser navigation requests (accepting `text/html`) are handled by Vue Router instead of being proxied.

To override the API base URL, set the `VITE_API_BASE` environment variable. If the frontend uses a separate origin, add its exact origin to the controller's [allowed origins](../README.md#network-access-and-security).
