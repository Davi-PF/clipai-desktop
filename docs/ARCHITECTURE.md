# Software Architecture — CLIPAÍ Desktop (`clipai-desktop`)

> **Version:** 1.0 (Sprint 0 — Foundation & Architecture Baseline)  
> **Stack:** Tauri v2 · Rust (Edition 2021) · React 19 · TypeScript (`strict: true`) · Vite · Tailwind CSS

---

## 1. High-Level Tauri v2 Hybrid Architecture

`clipai-desktop` follows a strict **Tauri v2 hybrid architecture** separating presentation (React inside Windows WebView2) from native system execution (Rust core):

```mermaid
flowchart LR
    subgraph UI["Frontend — WebView2 (React + TypeScript Strict)"]
        App["App / Diagnostic & Mini-Editor Views"]
        IpcClient["Typed IPC Client (@tauri-apps/api/core)"]
    end

    subgraph IPC["Tauri v2 IPC Boundary (Capabilities ACL)"]
        Cmds["#[tauri::command] Handlers"]
        Events["Tauri Events / Channels (Progress, Auth, Hotkey)"]
    end

    subgraph Core["Native Rust Core (src-tauri/src)"]
        Tray["tray/ (Implemented Sprint 0)"]
        Auth["auth/ (Implemented Sprint 1)"]
        Hotkey["hotkey/ (Implemented Sprint 2)"]
        Capture["capture/ (Implemented Sprint 2)"]
        Encoder["encoder/ (Implemented Sprint 2)"]
        Upload["upload/ (Planned Sprint 3)"]
    end

    subgraph OS["Windows OS & Sidecar"]
        WinTray["Shell NotifyIcon / Window Lifecycle"]
        Keyring["Windows Credential Manager (keyring)"]
        WGC["WGC + WASAPI Loopback / Mic"]
        FFmpeg["FFmpeg Sidecar (NVENC / AMF / QuickSync)"]
    end

    subgraph Cloud["CLIPAÍ Cloud"]
        API["clipai-api (FastAPI /api/v1)"]
        R2["Cloudflare R2 (Presigned PUT)"]
    end

    App --> IpcClient
    IpcClient <--> Cmds
    Events --> App
    Cmds --> Tray & Auth & Hotkey & Capture & Encoder & Upload
    Tray --> WinTray
    Auth --> Keyring
    Capture --> WGC
    Encoder --> FFmpeg
    Auth --> API
    Upload --> API
    Upload --> R2
```

### Design Principles
1. **Strictly Tauri v2 APIs:** Use `@tauri-apps/api/core` (`invoke`), `@tauri-apps/api/event` (`listen`), Tauri v2 `tauri::tray::TrayIconBuilder` / `tauri::menu::Menu`, and `src-tauri/capabilities/*.json`. Legacy Tauri v1 constructs (`@tauri-apps/api/tauri`, `tauri.conf.json` `allowlist`, `SystemTray`) are strictly forbidden.
2. **Thin IPC Boundary:** React never talks directly to the Windows Registry, filesystem paths outside scoped capabilities, credentials, or raw media sockets. Heavy lifting and secrets stay inside Rust.
3. **Anti-Cheat Safety:** Zero DLL injection, zero `DXGI`/`Direct3D` process hooking. Capture relies exclusively on documented user-mode OS APIs (**Windows Graphics Capture** + **WASAPI**).

---

## 2. Planned Rust Module Structure (`src-tauri/src/`)

| Module | Status | Responsibility |
| :--- | :---: | :--- |
| `main.rs` & `lib.rs` | **Sprint 0** | Entry point, Windows subsystem attribute (`windows_subsystem = "windows"` in release), Tauri builder setup, event hooks, and command registration. |
| `commands/` (`commands.rs` in Sprint 0) | **Sprint 0** | Thin `#[tauri::command]` boundary functions (`get_app_info` in Sprint 0), input validation, and typed serializable DTOs. |
| `tray/` (`tray.rs`) | **Sprint 0** | Native Windows System Tray icon (`tray-icon` feature), PT-BR context menu (`Abrir CLIPAÍ`, `Sair`), left-click window restore, and `CloseRequested` hide-to-tray interception. |
| `auth/` (`mod.rs`, `deep_link.rs`, `keyring_store.rs`) | **Sprint 1** | Deep Link callback handling (`clipai://auth/callback?code=...&state=...`), single-instance handoff, CSRF `state` validation, one-time code exchange with `clipai-api`, Refresh Token persistence via `keyring`, and in-memory `access_token` single-flight refresh. |
| `hotkey/` (`mod.rs`) | **Sprint 2** | Global keyboard shortcut registration (`F8` default) via `tauri-plugin-global-shortcut` with conflict reporting and runtime rebinding. |
| `capture/` (`mod.rs`, `config.rs`, `game_detector.rs`, `segments.rs`, `audio_loopback.rs`) | **Sprint 2** | Foreground active game window detection (Win32 read-only), circular MPEG-TS Replay Buffer (`30s` / `60s`, `720p` / `1080p`), WASAPI Loopback + optional mic audio streaming, and local `.mp4` clip saving (`clip_<timestamp>.mp4`). |
| `encoder/` (`mod.rs`) | **Sprint 2** | FFmpeg resolution (sidecar / `PATH`) and hardware H.264 encoder probing (`h264_nvenc` -> `h264_amf` -> `h264_qsv` -> `libx264`). |
| `upload/` | *Sprint 3* | 3-phase Presigned URL upload pipeline with `clipai-api`, streaming `PUT` to Cloudflare R2 with real-time progress events, upload confirmation, and automatic clipboard copy of `/c/[slug]`. |

---

## 3. Deep Link Authentication Flow (`clipai://` + `keyring`) — Implemented Sprint 1

To avoid embedding browser login forms or storing passwords/refresh tokens in WebView `localStorage`, authentication delegates interactive login to the user's system browser and returns via a registered custom URI scheme:

```mermaid
sequenceDiagram
    autonumber
    actor User as Gamer (Windows)
    participant App as clipai-desktop (Rust + React)
    participant Browser as System Browser (clipai-web)
    participant API as clipai-api (FastAPI)
    participant Creds as Windows Credential Manager (keyring)

    User->>App: Clicks "ENTRAR PELO NAVEGADOR"
    App->>App: Generates random single-use CSRF state (Mutex<Option<String>>)
    App->>Browser: Opens ${VITE_WEB_URL}/auth/desktop?state=...
    User->>Browser: Authenticates (email/password + optional 2FA or Discord)
    Browser->>API: POST /api/v1/auth/desktop/code (single-use 60s code)
    Browser->>App: Redirects to clipai://auth/callback?code=...&state=...
    App->>App: Single-instance + deep-link validates & consumes state, focuses window
    App->>API: POST /api/v1/auth/desktop/exchange (code)
    API-->>App: 200 OK (access_token [15m], refresh_token [30d], user)
    App->>Creds: Stores refresh_token securely via keyring crate (service: com.clipai.desktop)
    App->>App: Keeps access_token in JS memory only; refreshes via /auth/desktop/refresh
```

### Credential Storage Rules
- **Refresh Token:** Persisted exclusively in Windows Credential Manager (`keyring` crate, service `com.clipai.desktop`, account `refresh_token`), never in plaintext JSON, SQLite, `sessionStorage`, or `localStorage`.
- **Access Token:** Held strictly in memory with single-flight `401` refresh rotation against `POST /api/v1/auth/desktop/refresh` and revocation via `POST /api/v1/auth/desktop/logout`.

---

## 4. FFmpeg Sidecar Strategy — Planned Sprint 2/3

`clipai-desktop` will bundle an external FFmpeg binary as a **Tauri v2 Sidecar** (`bundle.externalBin` in `tauri.conf.json` resolving target-triple binary `binaries/ffmpeg-x86_64-pc-windows-msvc.exe`):

1. **Process Isolation & Licensing:** Running FFmpeg as an out-of-process sidecar keeps the Rust core free of static GPL linkage issues and isolates codec crashes from the desktop tray process.
2. **Hidden Console Window:** On Windows, sidecar invocations must pass `CREATE_NO_WINDOW` (`0x08000000`) so no terminal flashes during gameplay or background trimming.
3. **Hardware Encoder Priority:** At startup/probe time, `encoder` checks encoder availability in priority order:
   1. NVIDIA `h264_nvenc`
   2. AMD `h264_amf`
   3. Intel `h264_qsv` (QuickSync)
   4. Software fallback (`libx264` preset `veryfast`) only when no hardware encoder is present.
4. **Fast Mini-Editor Trim & Thumbnail:**
   - Trimming the selected `[start, end]` range uses stream copy (`-c copy`) or keyframe-aligned re-muxing/re-encoding to stay under the **`100 MB` / `120s`** contract limits.
   - A single frame at the midpoint/start offset is extracted directly to `image/webp` for upload alongside the `.mp4`.

---

## 5. Cloudflare R2 Direct Upload Flow (Reused `clipai-api` Contract) — Planned Sprint 3

Media bytes **never** transit through `clipai-api`. `clipai-desktop` reuses the exact 3-phase Presigned URL flow documented in `clipai-api` / `clipai-web`:

```mermaid
sequenceDiagram
    autonumber
    participant Desktop as clipai-desktop (Rust Uploader)
    participant API as clipai-api (/api/v1)
    participant R2 as Cloudflare R2 (S3 Presigned PUT)

    Desktop->>Desktop: Validates video <= 100 MB, duration <= 120s, MIME video/mp4 + image/webp
    Desktop->>API: POST /api/v1/clips/upload-url (Bearer JWT + clip metadata)
    API-->>Desktop: 201 Created (clip_id, video_upload_url, thumbnail_upload_url, expires_in=900)
    par Streaming Upload
        Desktop->>R2: PUT video_upload_url (Stream file bytes, emits progress events to React)
        R2-->>Desktop: 200 OK
    and Thumbnail Upload
        Desktop->>R2: PUT thumbnail_upload_url (image/webp bytes)
        R2-->>Desktop: 200 OK
    end
    Desktop->>API: POST /api/v1/clips/{clip_id}/confirm-upload (Bearer JWT)
    API-->>Desktop: 200 OK (ClipResponse including slug)
    Desktop->>Desktop: Copies ${VITE_WEB_URL}/c/${slug} to Windows Clipboard & notifies user
```

---

## 6. Environment Variables (`.env.example`)

| Variable | Default (Local Dev) | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:8000/api/v1` | Base URL for `clipai-api` REST endpoints. |
| `VITE_WEB_URL` | `http://localhost:3000` | Base URL for `clipai-web` (used for browser OAuth launch and `/c/[slug]` share links). |

> **Security Rule:** Never store R2 access keys, JWT signing secrets, or user tokens in `VITE_*` variables. All `VITE_*` variables are bundled into the frontend and treated as public configuration.
