# AGENTS.md — Permanent Rules for Coding Agents (`clipai-desktop`)

This document establishes non-negotiable engineering rules for any AI agent or contributor working on **`clipai-desktop`** (Native Windows Desktop client for **CLIPAÍ**).

---

## 1. Read `/docs` Before Coding (Mandatory)

Before creating, modifying, or refactoring any Rust module, Tauri configuration, React component, or test, you **MUST** consult:

1. [`docs/PRD.md`](docs/PRD.md): Locked MVP vs. Post-MVP scope, business limits (`100 MB`, `120s`), privacy options, System Tray lifecycle, and user journeys.
2. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): Tauri v2 IPC boundaries, planned `src-tauri/src/` modules (`auth`, `capture`, `encoder`, `upload`, `tray`, `hotkey`), Deep Link + `keyring` flow, FFmpeg sidecar strategy, R2 Presigned URL pipeline, and `.env.example` variables.
3. [`docs/GIT_WORKFLOW.md`](docs/GIT_WORKFLOW.md): GitHub Flow branching, cross-repo mirrored branches (`clipai-api` / `clipai-web`), atomic Conventional Commits, and merge policy.

---

## 2. Strictly Tauri v2 (Zero Legacy Tauri v1)

- Use **exclusively Tauri v2 APIs**:
  - Frontend: `@tauri-apps/api/core` (`invoke`), `@tauri-apps/api/event` (`listen`), official Tauri v2 plugins.
  - Rust: `tauri` v2 crate (`tauri::tray::TrayIconBuilder`, `tauri::menu::{Menu, MenuItem}`, `AppHandle`, `WindowEvent::CloseRequested`), `tauri-build` v2, and `src-tauri/capabilities/*.json`.
- **Forbidden:** Do NOT use Tauri v1 constructs (`@tauri-apps/api/tauri`, `tauri.conf.json` `allowlist`, `SystemTray` / `CustomMenuItem`, `tauri::api`).

---

## 3. Git & Atomic Commit Discipline

1. **Never commit directly to `main` after Sprint 0:** Always check `git branch --show-current` and work on a dedicated branch (`feat/<name>`, `fix/<name>`, `refactor/<name>`, `docs/<name>`, `chore/<name>`, `test/<name>`).
2. **Mirrored Cross-Repo Branches:** When integrating changes with `clipai-api` or `clipai-web`, use the exact same branch name across repositories.
3. **Atomic Conventional Commits (English):** Format `<type>(<scope>): <imperative lowercase description>` (`<= 72` chars) using valid scopes (`tauri`, `rust`, `ui`, `auth`, `capture`, `encoder`, `upload`, `tray`, `ci`, `deps`, `docs`, `test`). Stage selectively (`git add <paths>`).

---

## 4. Language & Design System Fidelity

### 4.1. Language Split
- **English (`en-US`):** All source code, Rust modules/structs/functions, TypeScript files/interfaces/hooks, test names, commit messages, and technical documentation.
- **Brazilian Portuguese (`pt-BR`):** 100% of user-facing UI copy, diagnostic labels, errors, tooltips, accessibility attributes (`aria-label`, `title`), and Windows System Tray menu items (`Abrir CLIPAÍ`, `Sair`).

### 4.2. CLIPAÍ Design System Tokens (Mirrored from `clipai-web`)
Never invent arbitrary colors outside the official palette:
- **Base Dark Mode:** `--bg-deep: #061C2C`, `--bg-surface: #193347`, `--bg-elevated: #334B60`, `--border-muted: #4F6478`, `--text-muted: #6C7F91`, `--text-secondary: #91A1B2`, `--text-primary: #B7C7D6`.
- **Semantic:** Danger (`#F06A76`, `#D93848`, `#8C2332`), Warning (`#E8B04B`), Success (`#2EB886`, `#1D6F56`).
- **Typography:**
  - **Bebas Neue (`font-display`):** Logo `CLIPAÍ`, main titles, and primary CTA buttons (uppercase with `letter-spacing: 0.06em`).
  - **JetBrains Mono (`font-mono`):** Body copy, technical metadata, badges, inputs, and status labels.

---

## 5. Code Quality, Low Cognitive Complexity & Security

1. **SonarCloud Quality Gate:**
   - Keep **cognitive complexity `< 15`** per function/component. Extract pure helpers and small subcomponents instead of nesting conditionals.
   - Avoid code duplication (`< 3%`).
   - TypeScript `strict: true`: **zero `any`**, `as any`, `@ts-ignore`, or `@ts-expect-error`.
   - Rust: zero compiler or Clippy warnings (`cargo clippy -- -D warnings`), formatted with `cargo fmt`. Avoid `.unwrap()` / `.expect()` in production runtime paths; return `Result` / mapped error types cleanly.
2. **Testing Mandate:**
   - Every Rust module must include unit tests under `#[cfg(test)]` verifying pure logic and IPC serialization.
   - Every frontend utility, hook, and UI component must have Vitest + Testing Library tests maintaining **`>= 80%` coverage**.
3. **Security & Anti-Cheat Boundaries:**
   - Never commit `.env`, `.env.local`, API keys, or temporary `.mp4`/`.webm` artifacts.
   - Never inject DLLs or hooks into external game processes; capture strictly via Windows Graphics Capture (WGC) and WASAPI.
   - Never persist auth tokens in `localStorage`; use Windows Credential Manager (`keyring`) for Refresh Tokens and Rust memory for Access Tokens.

---

## 6. Pre-Commit Validation Checklist

Before committing or opening a Pull Request, all commands below must pass with **zero errors and zero warnings**:

```bash
# Rust (inside src-tauri/)
cargo fmt --check
cargo clippy -- -D warnings
cargo test

# Frontend (repo root)
npm run lint
npx tsc --noEmit
npm test -- --coverage
```
