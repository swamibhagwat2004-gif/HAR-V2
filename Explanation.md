# Human Activity Recognition (HAR) - Complete Technical Report

## Table of contents (index)

| Section | What it covers | Anchor / heading |
|---|---|---|
| Executive summary | Full system purpose, current implementation status, and key risks | `#executive-summary` |
| Project inventory — what the project uses | Framework, frontend stack, runtime services, backend status, tooling, and integrations | `#project-inventory--what-the-project-uses` |
| Architecture by layer | Layered breakdown: UI, detection engine, classification logic, runtime APIs, data state | `#architecture-by-layer` |
| Components & boundaries | File-level component responsibilities, interfaces, and ownership boundaries | `#components--boundaries` |
| Data flow & state | End-to-end runtime flow from input source to output UI/alerts | `#data-flow--state` |
| Decision points & branching | Exact decision points for mode selection, classification branches, and alerts | `#decision-points--branching` |
| Operational view | Deployment model, scripts, environment assumptions, and production posture | `#operational-view` |
| Assumptions & open questions | Known unknowns and items to close before production rollout | `#assumptions--open-questions` |

## Executive summary

This project is a browser-based Human Activity Recognition dashboard that performs pose estimation and activity classification in near real time using webcam or uploaded video input. The current implementation is a frontend-first architecture built with React + TypeScript + Vite, integrating MediaPipe Tasks Vision for skeletal landmark extraction and a custom rule-based classifier for human activity labeling.

Core capabilities currently implemented:

- Camera mode and video-upload mode
- Real-time pose overlay rendering on canvas
- Activity classification (`Standing`, `Sitting`, `Walking`, `Bending`, `Squatting`, `Waving`, `Standing (Arms Raised)`, `Fall Detected`)
- FPS tracking and trend graph
- Activity log and distribution panel
- Fall alert modal with buzzer sound

Primary architectural characteristics:

- No dedicated backend API in the active runtime path
- No persistent database for session storage
- All detection/classification/state updates occur client-side in browser memory

Key risks and constraints:

- Rule-based pose heuristics are sensitive to camera angle, occlusion, multi-person overlap, and partial body visibility
- Label stability vs responsiveness requires careful balancing
- No model calibration or supervised validation dataset integrated yet

## Project inventory — what the project uses

### Languages & runtimes

| Item | Role | Scope |
|---|---|---|
| TypeScript | Main application language | In-repo |
| JavaScript | Tooling/config files | In-repo |
| Browser runtime | Executes UI + media + inference + audio APIs | External |
| Node.js/npm | Dependency management, dev/build/lint scripts | External |

### Frameworks & libraries

| Item | Role in project | Scope |
|---|---|---|
| React 18 | Component rendering and state lifecycle | External dependency |
| Vite 5 | Dev server and frontend bundling | External dependency |
| Tailwind CSS | Utility-first UI styling | External dependency |
| `@mediapipe/tasks-vision` | Pose landmark inference engine | External dependency |
| `lucide-react` | UI icon set | External dependency |
| `@supabase/supabase-js` | Installed but not used in active runtime path | External dependency |

### Frontend stack (implemented)

| Layer | Implementation |
|---|---|
| UI framework | React + functional components |
| State handling | React local state + refs |
| Styling | Tailwind utility classes |
| Visual analytics | Custom SVG graph for FPS |
| Alerts | Modal overlay + Web Audio buzzer |

### Backend stack (current status)

| Area | Current state |
|---|---|
| API server | Not implemented in active flow |
| Service layer | Rule logic exists in frontend utility module |
| DB persistence | Not implemented for runtime detections |
| Queue/jobs | Not implemented |
| Auth | Not implemented |

### Build / package / run tooling

| Script / file | Purpose |
|---|---|
| `npm run dev` | Start local Vite dev server |
| `npm run build` | Build production static assets |
| `npm run preview` | Preview production build locally |
| `npm run lint` | ESLint checks |
| `npm run typecheck` | TypeScript no-emit checks |
| `setup.bat` | Windows setup helper (install deps) |
| `install_and_run.bat` | Windows install + run + browser open flow |

### External APIs and browser integrations

| Integration | Usage |
|---|---|
| MediaPipe model/WASM CDN | Downloads runtime and pose model files |
| `navigator.mediaDevices.getUserMedia` | Camera stream acquisition |
| HTML `<video>` + object URL | Uploaded video playback |
| `<canvas>` rendering context | Draws pose skeleton and labels |
| Web Audio API | Fall/error buzzer generation |

### Security / observability / compliance posture

| Area | Current status |
|---|---|
| Auth / authorization | Not present |
| Secret management | No runtime secrets required for active path |
| Telemetry / tracing | Not implemented |
| Error reporting | UI-level alert text only |
| PII handling | Video frames processed in-memory in browser; no server persistence in current flow |

## Architecture by layer

### 1) Presentation layer

Main files:

- `src/App.tsx`
- `src/components/StatsCard.tsx`
- `src/components/FPSGraph.tsx`
- `src/components/ActivityLog.tsx`

Responsibilities:

- Layout orchestration
- Current activity display
- Session statistics and distribution display
- Activity log rendering
- Fall alert modal rendering

Failure modes:

- Visual lag if high-frequency updates are not throttled/stabilized
- Misleading stats if noisy labels are counted without transitions

### 2) Detection orchestration layer

Main file:

- `src/components/PoseDetection.tsx`

Responsibilities:

- Source mode handling (camera/upload)
- MediaPipe model initialization
- Frame loop lifecycle (`requestAnimationFrame`)
- Overlay drawing (pose lines + highlighted hand/face points)
- Label smoothing and stability gating before emitting activity

Failure modes:

- Camera permission denial
- Uploaded video playback failure
- Model initialization failures (network/runtime)
- Stale loop state if lifecycle transitions are mishandled

### 3) Classification/domain logic layer

Main file:

- `src/utils/activityClassifier.ts`

Responsibilities:

- Converts pose landmarks into discrete activity labels via rule checks
- Applies posture geometry checks for sitting/standing/walking differentiation
- Performs fall detection heuristics

Failure modes:

- Threshold sensitivity under varying camera setups
- Partial body visibility causing ambiguous state transitions
- Multi-person frame contamination (single-pose selection mismatch)

### 4) Browser runtime services layer

External runtime providers:

- MediaPipe Tasks Vision runtime
- Browser media APIs
- Canvas graphics API
- Web Audio API

Responsibilities:

- Frame decoding/input delivery
- Pose inference
- Overlay output
- Audio alert signaling

### 5) Data/state layer

Current model:

- Ephemeral in-memory state only (no persistence)

Stored session data:

- Current activity
- Activity counts
- Activity log (recent events)
- FPS series
- Session duration

## Components & boundaries

### `App.tsx`

Purpose:

- Top-level state container and dashboard coordinator

Inputs:

- Activity, FPS, and session updates from `PoseDetection`

Outputs:

- Derived dashboard views and alert state

Boundary:

- Owns business-level UI state; does not run inference directly

### `PoseDetection.tsx`

Purpose:

- Detection engine adapter between media source and classifier callbacks

Inputs:

- `isDetecting`, user interactions (mode toggle/upload/start/stop)

Outputs:

- `onActivityDetected(activity)`
- `onSessionUpdate(durationSeconds)`
- `onFpsUpdate(fps)`

Boundary:

- Runs media/inference loop; should not own high-level dashboard aggregation logic

### `activityClassifier.ts`

Purpose:

- Pure activity decision function from landmark vectors

Inputs:

- Array of 33 pose landmarks

Outputs:

- Activity label string

Boundary:

- Stateless domain logic; independent of UI/runtime lifecycle

### `ActivityLog.tsx`

Purpose:

- Minimal recent event list visualization

Boundary:

- Pure view component; no classification responsibility

### `FPSGraph.tsx`

Purpose:

- Operational performance trend visualization

Boundary:

- Presentation-only; no inference impact

### `StatsCard.tsx`

Purpose:

- Reusable dashboard metric tile

Boundary:

- Pure UI component

## Data flow & state

### Runtime sequence

1. User selects camera or upload mode.
2. User presses Start.
3. `PoseDetection` initializes playback and inference loop.
4. For each frame:
   - MediaPipe returns landmarks
   - Canvas overlay is drawn
   - Classifier computes label
   - Smoothing + stability filter chooses emitted label
   - Parent state updates (only on meaningful transitions)
5. Dashboard components render updated activity, fps, and history.
6. If fall is detected, modal + buzzer alert are triggered.

### State ownership map

| State | Owner |
|---|---|
| Detecting status | `App.tsx` (prop passed to `PoseDetection`) |
| Source mode/upload status | `PoseDetection.tsx` |
| Session stats/log | `App.tsx` |
| Label smoothing buffers | `PoseDetection.tsx` refs |
| Fall alert visibility | `App.tsx` |

### Data lifecycle

- Session starts with detection start.
- Data accumulates in memory.
- Data clears on refresh or explicit lifecycle reset.

## Decision points & branching

### Source branch

- Camera path -> `getUserMedia`
- Upload path -> file select + object URL + video playback

### Detection readiness branch

- If model not loaded, detection blocks and error is shown.

### Classifier branch order

High-level order used by classifier:

1. Invalid input -> `Unknown`
2. Fall conditions
3. Standing guard
4. Sitting conditions
5. Bending
6. Standing/waving branch
7. Walking branch
8. Squatting
9. Default standing

### Stability branch

- Raw frame label is smoothed in short window.
- New activity only becomes stable after repeated confirmation frames.
- Fall detection remains immediate for safety.

## Operational view

### Deployment model

Current:

- Single frontend deployable (static assets)
- No active backend/API service in runtime path

Recommended report language:

- “Edge/browser inference architecture with optional future backend persistence module.”

### Environment and configuration

Current:

- No mandatory environment variables for active flow
- Model/CDN endpoints hardcoded in detection component

Future-ready recommendations:

- Move model URL and runtime delegate to env/config
- Add per-environment threshold config for classifier calibration

### Build and release flow

Development:

- `npm install`
- `npm run dev` or `install_and_run.bat`

Production:

- `npm run build`
- Host generated static bundle on any static hosting provider

### Performance posture

- FPS depends on input resolution, device capability, and browser runtime
- CPU delegate currently chosen for compatibility stability

## Assumptions & open questions

1. Supabase is installed but not yet integrated for session persistence/reporting.
2. No backend service is currently required for core functionality, but may be needed for audit logs and centralized analytics.
3. Classifier thresholds are manually tuned and should be validated with a labeled dataset for production-grade accuracy claims.
4. Multi-person scenes currently rely on single-pose output; explicit target-person selection is not implemented.
5. No CI/CD workflow file is present in supplied context; release process appears local/manual.
