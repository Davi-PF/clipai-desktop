# Git Workflow, Branching & Atomic Commits — CLIPAÍ (`clipai-desktop`)

Este documento define o fluxo oficial de controle de versão, nomenclatura de branches, sincronização cross-repo e política de commits atômicos no repositório **`clipai-desktop`**.

---

## 1. Modelo de Branching (GitHub Flow)

O `clipai-desktop` adota o **GitHub Flow**:

- **`main`:** Branch principal, protegida e **sempre compilável e estável** (Rust + Frontend + CI verde no runner `windows-latest`).
- **Proibição de Push Direto na `main` (pós-Sprint 0):** Após a inicialização da Sprint 0, é estritamente proibido desenvolver ou commitar diretamente na `main`. Toda alteração deve nascer em uma branch dedicada a partir da `main` atualizada e retornar via **Pull Request (PR)**.

```bash
# Sempre sincronize antes de iniciar uma nova tarefa
git checkout main
git pull --ff-only origin main
git checkout -b feat/nome-da-feature
```

---

## 2. Padrão de Nomenclatura de Branches

Todas as branches devem seguir estritamente o formato em **inglês (`en-US`)** e **`kebab-case`**:

| Prefixo | Finalidade | Exemplos |
| :--- | :--- | :--- |
| `feat/<short-name>` | Novas funcionalidades, módulos Rust, telas ou integrações | `feat/deeplink-auth`, `feat/wgc-replay-buffer` |
| `fix/<short-name>` | Correções de bugs, regressões de captura, IPC ou layout | `fix/tray-window-restore`, `fix/r2-upload-timeout` |
| `refactor/<short-name>` | Refatoração interna sem mudança de comportamento externo | `refactor/encoder-probe-traits` |
| `docs/<short-name>` | Criação ou atualização de documentação (`/docs`, `AGENTS.md`, `README.md`) | `docs/update-architecture-s2` |
| `chore/<short-name>` | Dependências, scripts, configs de build, CI ou templates | `chore/bump-tauri-plugins`, `chore/ci-cache` |
| `test/<short-name>` | Adição ou ampliação exclusiva de cobertura de testes | `test/ipc-error-handling` |

---

## 3. Sincronização Cross-Repo (`clipai-api` <-> `clipai-web` <-> `clipai-desktop`)

O `clipai-desktop` compartilha contratos de autenticação e upload diretamente com `clipai-api` e fluxos web (Deep Link login e links `/c/[slug]`) com `clipai-web`:

1. **Branches Espelhadas:** Sempre que uma entrega exigir alterações coordenadas entre repositórios (ex.: fluxo de autorização Deep Link ou metadados extras de upload), utilize **exatamente o mesmo nome de branch** nos repositórios envolvidos (ex.: `feat/desktop-deeplink-auth` em `clipai-api`, `clipai-web` e `clipai-desktop`).
2. **Ordem de Merge:** Endpoints novos ou contratos alterados no `clipai-api` devem ser revisados/mergeados antes (ou referenciados explicitamente no PR do `clipai-desktop` usando `.github/pull_request_template.md`).

---

## 4. Política de Commits Atômicos & Conventional Commits

### 4.1. Formato Obrigatório da Mensagem
Todas as mensagens de commit devem estar em **inglês (`en-US`)**, no modo imperativo e minúsculo, respeitando o limite máximo de **72 caracteres** na linha de assunto:

```text
<type>(<scope>): <imperative lowercase description>
```

- **Tipos aceitos:** `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`.
- **Escopos válidos para `clipai-desktop`:**
  - `tauri` — Configuração Tauri v2 (`tauri.conf.json`, `capabilities/`, `build.rs`, bundling)
  - `rust` — Core Rust geral (`main.rs`, `lib.rs`, `commands`, utilitários compartilhados)
  - `ui` — Interface React, componentes, estilos Tailwind/tokens e wrapper de IPC
  - `auth` — Fluxo de login por Deep Link (`clipai://`), PKCE e `keyring`
  - `capture` — Captura WGC, detecção de jogo ativo e áudio WASAPI
  - `encoder` — Hardware encoding (NVENC/AMF/QuickSync), Replay Buffer e trim/FFmpeg sidecar
  - `upload` — Pipeline Presigned URL `clipai-api`, PUT Cloudflare R2 e cópia para clipboard
  - `tray` — System Tray nativo, menu PT-BR e comportamento de fechar/ocultar janela
  - `ci` — Workflows do GitHub Actions e `sonar-project.properties`
  - `deps` — `Cargo.toml`, `package.json`, lockfiles e dependências
  - `docs` — Documentação em `/docs`, `AGENTS.md`, `README.md` e templates
  - `test` — Suítes de teste (Rust `#[cfg(test)]` e Vitest/Testing Library)

### 4.2. Regras de Atomicidade
1. **Uma única responsabilidade lógica por commit:** Não misture alterações de backend Rust com ajustes de CI ou refatorações não relacionadas no mesmo commit.
2. **Cada commit deve compilar e passar nos checks:** Garanta integridade antes de registrar o commit (`cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, `npm run lint`, `npx tsc --noEmit`, `npm test`).
3. **Stage seletivo:** Prefira `git add <caminhos-específicos>` em vez de `git add .`.

---

## 5. Pull Requests, CI e Estratégia de Merge

1. **Abertura de PR:** Toda entrada na `main` ocorre via Pull Request preenchido com `.github/pull_request_template.md`.
2. **Critérios Obrigatórios para Merge:**
   - CI em `windows-latest` (`.github/workflows/ci.yml`) 100% verde: ESLint, Typecheck, Vitest com cobertura, `cargo fmt --check`, `cargo clippy -- -D warnings` e `cargo test`.
   - **Quality Gate do SonarCloud** aprovado (0 Bugs, 0 Vulnerabilities, cobertura `>= 80%`, baixa complexidade cognitiva e duplicação `< 3%`).
3. **Estratégia de Merge (Preservação de Commits Atômicos):**
   - Utilize **`Rebase and merge`** (preferencial) ou **`Merge commit`**.
   - **Proibido usar `Squash and merge`**, pois destrói o histórico granular dos commits atômicos.
4. **Limpeza Pós-Merge:** Exclua a branch após o merge na `main`.
