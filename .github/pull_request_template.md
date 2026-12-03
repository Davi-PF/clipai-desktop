## Resumo das Alterações
<!-- Descreva de forma objetiva o que foi implementado, corrigido ou atualizado neste PR. -->

## Tipo de Mudança
- [ ] `feat` (nova funcionalidade / módulo Rust / tela)
- [ ] `fix` (correção de bug ou regressão)
- [ ] `refactor` (refatoração sem alteração de comportamento)
- [ ] `docs` (atualização de documentação)
- [ ] `chore` / `ci` (dependências, build, CI/CD)
- [ ] `test` (adição ou ampliação de testes)

## Sincronização Cross-Repo (`clipai-api` / `clipai-web`)
<!-- Informe se há branch/PR espelhado em outro repositório do ecossistema CLIPAÍ. -->
- Branch / PR relacionado: N/A

## Checklist Obrigatório
- [ ] Commits atômicos seguindo Conventional Commits (`docs/GIT_WORKFLOW.md`).
- [ ] Rust validado: `cargo fmt --check`, `cargo clippy -- -D warnings` e `cargo test` sem avisos ou falhas.
- [ ] Frontend validado: `npm run lint`, `npx tsc --noEmit` e `npm test -- --coverage` passando.
- [ ] Tokens do Design System (`#061C2C`, **Bebas Neue** + **JetBrains Mono**) e UI/bandeja em **PT-BR** respeitados.
- [ ] Apenas APIs oficiais do **Tauri v2** utilizadas (zero sintaxe legada Tauri v1).
- [ ] Nenhum segredo, token privado, mídia temporária ou arquivo `.env` incluído no diff.
