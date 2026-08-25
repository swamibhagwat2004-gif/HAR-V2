# Human Activity Recognition: Tech Stack, Features, and File Format Guide

## 1) Project Overview

This project is a browser-based Human Activity Recognition (HAR) dashboard that uses a webcam feed and MediaPipe pose landmarks to classify user activity in real time. The UI renders live camera output, skeletal overlays, session statistics, and an activity history log.

At runtime, the app continuously:

1. Captures frames from the webcam.
2. Runs MediaPipe pose detection on each frame.
3. Applies rule-based activity classification.
4. Updates dashboard cards, distribution bars, and activity log.

---

## 2) Features (In Depth)

### 2.1 Real-time camera detection loop

- Uses `navigator.mediaDevices.getUserMedia()` to request camera access.
- Starts capture at approximately `1280x720`.
- Runs frame-by-frame inference using `requestAnimationFrame` for smooth updates.
- Stops tracks and clears canvas when detection is toggled off.

### 2.2 Pose landmark extraction and visualization

- Uses `@mediapipe/tasks-vision` with `PoseLandmarker`.
- Loads WASM files from jsDelivr and model asset from Google Cloud Storage.
- Runs in `VIDEO` mode with `numPoses: 1`.
- Draws:
  - Keypoints (landmarks)
  - Skeleton connectors (`POSE_CONNECTIONS`)
- Overlays are rendered on a canvas on top of the live video element.

### 2.3 Rule-based activity classification

The classifier in `src/utils/activityClassifier.ts` uses landmark geometry and angle heuristics:

- Knee angle (left and right) to infer standing vs squatting vs intermediate poses.
- Shoulder/hip/nose relationships to infer bending or seated postures.
- Wrist and arm angle checks to infer raised arms and waving-like motion.

Recognized outputs include:

- `Standing`
- `Standing (Arms Raised)`
- `Sitting`
- `Squatting`
- `Bending`
- `Walking`
- `Waving`
- `Unknown` (insufficient landmarks)

### 2.4 Live dashboard metrics

Session state is maintained in `src/App.tsx`:

- **Current Activity:** latest classifier result.
- **Total Detections:** incremented each inference cycle where landmarks are found.
- **Session Time:** elapsed seconds from detection start.
- **Activity Distribution:** count + percentage progress bars for each detected label.

### 2.5 Activity log panel

- Stores recent activity events as `{ activity, timestamp }`.
- Keeps the most recent 10 entries.
- Displays formatted local time (`toLocaleTimeString`) for each entry.

### 2.6 Detection lifecycle and UX feedback

- Start/Stop button with loading and disabled states.
- Header status badge:
  - `Detecting` with animated green dot
  - `Stopped` with neutral indicator
- Error surface for:
  - Camera permission denial
  - Model initialization failures
  - Start attempt before model is loaded

---

## 3) Data and Runtime Flow

```text
User clicks Start
  -> Camera stream opens
  -> Pose model already loaded (or waits if still loading)
  -> Per frame:
       - detectForVideo(video, timestamp)
       - draw image + landmarks + connectors
       - classifyActivity(landmarks)
       - update activity log and stats
       - update elapsed session time
  -> User clicks Stop
       - stop media tracks
       - cancel animation frame
       - clear overlay canvas
```

---

## 4) Tech Stack (Detailed)

### 4.1 Core framework and language

| Technology | Why it is used | Where it appears |
|------------|----------------|------------------|
| `React 18` | Component-based UI with reactive state updates | `src/App.tsx`, `src/components/*.tsx` |
| `TypeScript` | Type safety for props, state, and utility logic | Entire `src/` and `vite.config.ts` |
| `Vite 5` | Fast dev server and modern bundling | `vite.config.ts`, npm scripts |

### 4.2 ML / vision stack

| Technology | Why it is used | Where it appears |
|------------|----------------|------------------|
| `@mediapipe/tasks-vision` | Browser-friendly, real-time pose detection | `src/components/PoseDetection.tsx` |

### 4.3 Styling and design system

| Technology | Why it is used | Where it appears |
|------------|----------------|------------------|
| `Tailwind CSS` | Utility-first styling for rapid UI building | Tailwind classes in all `.tsx` files |
| `PostCSS` | Runs Tailwind processing pipeline | `postcss.config.js` |
| `Autoprefixer` | CSS vendor prefixing | `postcss.config.js` |

### 4.4 UI assets and developer tooling

| Technology | Why it is used | Where it appears |
|------------|----------------|------------------|
| `lucide-react` | Lightweight icon set for dashboard visual cues | `App.tsx`, `PoseDetection.tsx`, `ActivityLog.tsx` |
| `ESLint` + `typescript-eslint` | Code quality and linting for TS/React files | `eslint.config.js` |
| `@vitejs/plugin-react` | React transform integration for Vite | `vite.config.ts` |

### 4.5 Present but not currently wired in app flow

| Technology | Notes |
|------------|-------|
| `@supabase/supabase-js` | Installed dependency; no active references in current source files. |

---

## 5) npm Scripts and Their Purpose

From `package.json`:

| Script | Command | Purpose |
|--------|---------|---------|
| `npm run dev` | `vite` | Start local development server with HMR |
| `npm run build` | `vite build` | Create production build output |
| `npm run preview` | `vite preview` | Serve built app locally for verification |
| `npm run lint` | `eslint .` | Run lint checks across project |
| `npm run typecheck` | `tsc --noEmit -p tsconfig.app.json` | Validate TypeScript types without emitting files |

---

## 6) File Format Explanation (In Depth)

### 6.1 Source code file extensions

| Extension | Format | Meaning in this project |
|-----------|--------|-------------------------|
| `.tsx` | TypeScript + JSX | React component files with UI markup and logic |
| `.ts` | TypeScript | Non-JSX logic (e.g., helper/classifier functions) |
| `.d.ts` | Type declarations | Ambient typings for tooling/runtime globals |
| `.css` | Stylesheet | Global styles and Tailwind utility layers |
| `.html` | Markup | Root HTML shell with app mount point |
| `.js` | JavaScript config | Tool configuration files (Tailwind/PostCSS/ESLint) |
| `.json` | Structured data config | Dependencies, TS compiler configuration, lock file |
| `.bat` | Windows batch script | Local Windows setup automation |

### 6.2 Important root files and what each does

| File | Format | Explanation |
|------|--------|-------------|
| `package.json` | JSON | Declares dependencies/devDependencies and scripts used for build/dev/lint/typecheck |
| `package-lock.json` | JSON | Locks exact package tree to make installs reproducible |
| `index.html` | HTML | App shell containing `<div id="root">` and module script import for `src/main.tsx` |
| `vite.config.ts` | TypeScript | Vite configuration and React plugin setup |
| `eslint.config.js` | JS (flat config) | Lint rules for TS + React Hooks + React Refresh |
| `tailwind.config.js` | JS | Tailwind content scanning paths and theme extension point |
| `postcss.config.js` | JS | Registers `tailwindcss` and `autoprefixer` plugins |
| `tsconfig.json` | JSON | Root TS config that references app/node configs |
| `tsconfig.app.json` | JSON | TS compile behavior for browser app source |
| `tsconfig.node.json` | JSON | TS compile behavior for Node-side config files |
| `.gitignore` | Plain text | Files/directories excluded from Git tracking |
| `setup.bat` | Batch script | Windows one-click setup helper (`npm install`) |

### 6.3 `src/` file-by-file purpose

| Path | Purpose |
|------|---------|
| `src/main.tsx` | React bootstrap: renders app into DOM root |
| `src/App.tsx` | Main dashboard layout + top-level state management |
| `src/index.css` | Global app styles and Tailwind CSS base/utilities |
| `src/vite-env.d.ts` | Vite client type declarations |
| `src/components/PoseDetection.tsx` | Camera handling, pose inference loop, drawing overlays, start/stop control, error handling |
| `src/components/StatsCard.tsx` | Reusable stat card UI component |
| `src/components/ActivityLog.tsx` | Recent activity event list with timestamps |
| `src/utils/activityClassifier.ts` | Rule-based posture/activity classification from landmarks |

---

## 7) Current Architecture Notes

- The app is fully client-side; no backend calls are required for current features.
- Inference and rendering are done in-browser, so performance depends on device camera and GPU/CPU.
- Classifier is deterministic and heuristic-based, not model-trained on custom labels.
- Session data is in-memory state only; no persistence across page refresh.

---

## 8) Suggested Future Enhancements

- Add confidence scoring and smoothing to reduce activity jitter.
- Persist sessions using Supabase (already installed dependency).
- Add model/version toggle (lite/full) and FPS controls.
- Export logs/stats to CSV or JSON.
- Add tests for classifier edge cases using fixed landmark fixtures.
