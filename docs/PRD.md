# Product Requirements Document (PRD) — CLIPAÍ Desktop (`clipai-desktop`)

> **Versão:** 1.0 (Sprint 0 — Baseline Travada)  
> **Plataforma Alvo:** Windows 10 / Windows 11 (x86_64)  
> **Ecossistema:** `clipai-api` (FastAPI) · `clipai-web` (Next.js) · `clipai-bot` (Python) · `clipai-desktop` (Tauri v2 + Rust + React)

---

## 1. Visão do Produto

O **`clipai-desktop`** é o cliente nativo para Windows do ecossistema **CLIPAÍ**, projetado para permitir que jogadores brasileiros capturem seus melhores momentos em jogo com **Replay Buffer circular** (sem perda de desempenho e sem conflito com sistemas anti-cheat), façam o recorte rápido no próprio app e publiquem instantaneamente com cópia automática do link compartilhável `/c/[slug]`.

Enquanto o `clipai-web` oferece o hub social, coleções, player Bento e gerenciamento de conta, e o `clipai-bot` integra o ecossistema ao Discord, o `clipai-desktop` resolve a ponta de **captura e publicação em um clique** diretamente do desktop Windows com baixo consumo de RAM em segundo plano.

### Persona Principal
- **Jogador de PC competitivo/casual no Brasil:** joga títulos com anti-cheat kernel-level (Valorant, CS2, League of Legends, Fortnite, Apex), conversa no Discord e quer salvar os últimos 30s ou 60s apertando uma tecla (`F8`), cortar o excesso em 5 segundos e colar o link `/c/[slug]` no Discord ou WhatsApp sem abrir navegador ou editores pesados.

---

## 2. Escopo Travado: MVP (v1.0) vs. Pós-MVP (v1.1+)

### 2.1. Escopo Fechado do MVP (v1.0)

| Pilar | Requisito Funcional Travado | Sprint Alvo |
| :--- | :--- | :---: |
| **Fundação & Bandeja** | Aplicativo leve em Tauri v2 (`com.clipai.desktop`) residente na **bandeja do sistema do Windows (System Tray)** com menu em PT-BR (**Abrir CLIPAÍ**, **Sair**). Clicar no `X` da janela oculta para a bandeja sem encerrar o processo. | Sprint 0 |
| **Autenticação Segura** | Login via navegador padrão com retorno por **Deep Link** (`clipai://auth/callback?code=...`) + PKCE. Armazenamento seguro do Refresh Token no **Gerenciador de Credenciais do Windows (`keyring`)** e `access_token` mantido exclusivamente em memória. | Sprint 1 |
| **Captura Nativa Anti-Cheat Safe** | Zero injeção de DLL ou hooks em processos de jogos. Captura de vídeo via **Windows Graphics Capture (WGC)** e áudio via **WASAPI Loopback** (áudio do sistema) + **microfone opcional**, com detecção automática do jogo ativo em primeiro plano. | Sprint 2 |
| **Hardware Encoding & Replay Buffer** | Buffer circular configurável em memória/disco temporário com janelas de **`30s`** ou **`60s`**, resoluções **`720p`** ou **`1080p` a `60 FPS`**, utilizando encoder por hardware disponível (**NVENC**, **AMF** ou **QuickSync**) e disparo por atalho global (**`F8`** padrão, configurável). | Sprint 2 |
| **Mini-Editor & Upload Direto R2** | Mini-editor estilo **Lightshot** com linha do tempo de recorte usando a mesma máscara de escurecimento + blur do `clipai-web`, edição de título/jogo, seleção de privacidade e upload direto para o **Cloudflare R2** via Presigned PUT URL emitida pela `clipai-api`. | Sprint 3 |
| **Compartilhamento Instantâneo** | Ao confirmar o upload (`POST /api/v1/clips/{clip_id}/confirm-upload`), o link público `https://<web>/c/[slug]` é **copiado automaticamente para a área de transferência do Windows** com notificação de confirmação. | Sprint 3 |

### 2.2. Escopo Explícito Pós-MVP (v1.1+) — NÃO Implementar no MVP

Os itens abaixo ficam fora da v1.0 para preservar simplicidade, estabilidade e prazo de entrega:
- **Faixas de áudio separadas:** isolamento e mixagem independente de áudio do jogo vs. Discord vs. microfone.
- **Filtro de ruído no microfone:** supressão neural/RNNoise em tempo real na captura de entrada.
- **Overlay discreto in-game:** HUD flutuante sobreposto ao jogo para confirmação visual da gravação.
- **Auto-updater nativo:** atualização silenciosa via `tauri-plugin-updater` com assinatura de pacotes.

---

## 3. Regras de Negócio e Restrições

### 3.1. Limites de Mídia e Compatibilidade (`clipai-api`)
- **Tamanho máximo do clipe final:** **`100 MB`** (`104.857.600 bytes`), validado antes da solicitação da Presigned URL.
- **Duração máxima do clipe final:** **`120 segundos`** (`120s`), respeitada tanto na configuração do buffer quanto na janela de recorte do mini-editor.
- **Formato de saída:** MP4 (`video/mp4`, H.264 + áudio AAC) e thumbnail automática em WebP (`image/webp`), alinhados ao contrato da `clipai-api`.
- **Verificação de e-mail:** usuários sem e-mail verificado recebem `403 EMAIL_NOT_VERIFIED` da API; o app deve exibir orientação clara em PT-BR.

### 3.2. Privacidade do Clipe
- Opções disponíveis no mini-editor do MVP:
  - **`public`** (Público — visível no feed e perfil)
  - **`unlisted`** (Não listado — acessível apenas via link `/c/[slug]`)
  - **`private`** (Privado — visível apenas para o autor)
- O valor `friends` permanece reservado no contrato de tipos da API para compatibilidade futura.

### 3.3. Comportamento de Bandeja e Ciclo de Vida no Windows
- **Fechar janela (`X`):** oculta a janela principal para a bandeja do Windows sem interromper o Replay Buffer ou encerrar o processo.
- **Menu da Bandeja (PT-BR):**
  - **Abrir CLIPAÍ:** restaura, exibe e foca a janela principal (também acionado com clique esquerdo no ícone da bandeja).
  - **Sair:** encerra recursos ativos com segurança e finaliza o processo do aplicativo.
- **Baixo consumo em repouso:** quando minimizado para a bandeja sem gravação ativa, o processo deve manter footprint enxuto de memória.

### 3.4. Identidade Visual e Idioma
- **100% PT-BR na interface e bandeja:** textos, botões, atalhos, alertas de erro, tooltips e menus do sistema.
- **Design System espelhado do `clipai-web`:**
  - Dark Mode Frio (`#061C2C`, `#193347`, `#334B60`, `#4F6478`, `#6C7F91`, `#91A1B2`, `#B7C7D6`).
  - Semânticas: Vermelho (`#F06A76`, `#D93848`, `#8C2332`), Amarelo (`#E8B04B`), Verde (`#2EB886`, `#1D6F56`).
  - Tipografia híbrida: **Bebas Neue** (`CLIPAÍ`, títulos e CTAs em caixa alta com `letter-spacing: 0.06em`) e **JetBrains Mono** (textos, metadados técnicos e badges).

---

## 4. Jornadas Principais do Usuário

### Jornada 1 — Primeiro Acesso e Login por Deep Link
1. O usuário abre o `CLIPAÍ Desktop` pela primeira vez.
2. Clica em **Entrar com CLIPAÍ** (o navegador padrão abre na página de autorização do `clipai-web`).
3. Após autenticar no navegador, o browser redireciona para `clipai://auth/callback?code=...`.
4. O Windows entrega o Deep Link à instância única do `clipai-desktop`, que troca o código na `clipai-api`, salva o Refresh Token no Gerenciador de Credenciais (`keyring`) e mantém o `access_token` em memória.

### Jornada 2 — Captura em Segundo Plano com Replay Buffer (`F8`)
1. O usuário minimiza ou fecha (`X`) a janela; o app segue na bandeja do Windows monitorando a janela de jogo ativa.
2. O Replay Buffer circular grava continuamente em hardware (NVENC / AMF / QuickSync) os últimos `30s` ou `60s` (`720p` ou `1080p` a `60 FPS`).
3. Ao realizar uma jogada, o usuário pressiona **`F8`**.
4. O core Rust congela/salva o segmento circular sem travar o jogo e abre o mini-editor do clipe capturado.

### Jornada 3 — Mini-Editor Lightshot, Upload Direto R2 e Link no Clipboard
1. No mini-editor, o usuário ajusta os marcadores de início e fim (com máscara escura + blur idêntica ao `clipai-web`), escolhe título, confirma o jogo detectado e seleciona a privacidade.
2. Clica em **Enviar Clipe**.
3. O app realiza o trim rápido, extrai a thumbnail WebP, solicita as Presigned URLs na `clipai-api`, envia o vídeo e a thumbnail diretamente para o **Cloudflare R2** exibindo o progresso em tempo real e confirma o upload.
4. O link `/c/[slug]` é copiado automaticamente para a área de transferência do Windows para colagem imediata no Discord.
