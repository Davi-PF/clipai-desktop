# CLIPAÍ Desktop (`clipai-desktop`)

Aplicativo nativo Windows (Tauri v2 + Rust + React/TypeScript) do ecossistema **CLIPAÍ** para captura leve em segundo plano (**Replay Buffer**), mini-editor estilo Lightshot e upload direto para o **Cloudflare R2** com link instantâneo `/c/[slug]`.

> **Status Atual:** **Sprint 0 concluída** (Documentação, Fundação Tauri v2, System Tray nativo em PT-BR, diagnóstico IPC `get_app_info` e pipeline CI/SonarCloud).  
> Captura WGC/WASAPI, Replay Buffer, FFmpeg sidecar e login por Deep Link entram nas Sprints 1 a 3.

---

## Stack Principal

- **Desktop Shell & Core Nativo:** Tauri v2 (`2.13+`), Rust (Edition 2021), `tauri` (`tray-icon` feature)
- **Interface:** React 19, TypeScript (`strict: true`), Vite, Tailwind CSS, Lucide React
- **Tipografia & Tokens:** Bebas Neue + JetBrains Mono (`@fontsource/*`), Dark Mode Frio espelhado do `clipai-web`
- **Qualidade & CI:** `cargo fmt`, `cargo clippy -- -D warnings`, `cargo test`, ESLint, `tsc --noEmit`, Vitest + Testing Library, GitHub Actions (`windows-latest`) e SonarCloud

---

## Pré-requisitos (Windows)

- **Node.js** `22+` e **npm**
- **Rust** (`stable-x86_64-pc-windows-msvc` com `rustfmt` e `clippy`)
- **Microsoft Edge WebView2 Runtime** (nativo no Windows 10/11)
- **Visual Studio Build Tools** (Desktop development with C++ / Windows SDK)

---

## Como Executar Localmente

1. Instale as dependências do frontend:
   ```bash
   npm install
   ```
2. Copie o arquivo de ambiente exemplo (opcional para personalizar URLs locais):
   ```bash
   cp .env.example .env
   ```
3. Inicie o aplicativo Tauri v2 em modo de desenvolvimento:
   ```bash
   npm run tauri dev
   ```

> **Comportamento da Bandeja (System Tray):** Ao clicar no botão `X` da janela, o aplicativo oculta para a bandeja do Windows sem encerrar o processo. Para fechar completamente, clique com o botão direito no ícone da bandeja e selecione **Sair** (ou clique em **Abrir CLIPAÍ** para restaurar a janela).

---

## Validações de Qualidade

```bash
# Rust (dentro de src-tauri/)
cd src-tauri
cargo fmt --check
cargo clippy -- -D warnings
cargo test

# Frontend (na raiz)
cd ..
npm run lint
npx tsc --noEmit
npm test -- --coverage
```

---

## Documentação

- [PRD do Produto](docs/PRD.md)
- [Arquitetura Tauri v2](docs/ARCHITECTURE.md)
- [Fluxo Git & Commits Atômicos](docs/GIT_WORKFLOW.md)
- [Regras para Agentes (`AGENTS.md`)](AGENTS.md)
