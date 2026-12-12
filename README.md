# HoloDesk

Painel estilo JARVIS: projetos como cartões flutuantes, controlados por **mouse, teclado ou gesto de pinça**
(câmera opcional), com um assistente (Claude) que responde sobre os cartões. Genérico: não é amarrado a uma pessoa.

> **Estado atual:** dados **DEMO** (fixture). A integração real com o Project Tracker e a API do Claude estão
> **atrás de configuração explícita** e **não foram validadas**. O repositório estava vazio, então não havia Tracker para reaproveitar.

## Rodar no Windows (PowerShell)

Requisitos: Node 20+ (testado em 22). Abra em **http://localhost:5173** (localhost conta como contexto seguro para a câmera).

```powershell
npm install
copy .env.example .env      # sem chaves; modo demo funciona assim
npm run dev                 # web em :5173 + API em :8787
npm test                    # testes automatizados
npm run build               # typecheck + build de produção
```

`npm run dev` roda antes `npm run setup:assets`, que copia o WASM do MediaPipe e baixa `hand_landmarker.task`
para `public/models/`. Se o download falhar, baixe a URL impressa no terminal; sem o modelo, só a câmera/gestos ficam indisponíveis.

## Como usar

| Ação | Mouse | Teclado | Gesto (após "Ativar câmera") |
|---|---|---|---|
| Selecionar / abrir detalhes | clique | Tab + Enter/Espaço | pinça curta sobre o cartão |
| Mover cartão | arrastar | Alt + setas (Shift = passo maior) | segurar a pinça e mover; soltar fixa |
| Fechar detalhes | ✕ | Esc (foco volta ao cartão) | — |
| Restaurar disposição | botão | — | — |

* Mover só salva a posição **local** (`localStorage`, chave separada); nunca altera status/prioridade/dados do Tracker.
* Campos ausentes aparecem como "Não identificado".
* Evidências abrem só por clique/Enter. DEMO mostra texto fictício dentro do app; LIVE só abre `http(s)` devolvido pela fonte.
* "Desligar câmera" a qualquer momento: para todas as tracks e o resto segue funcionando. Os quadros **nunca** são gravados nem enviados.

## Voz e personalidade (opt-in)

* **Responder em voz:** checkbox no chat, desligado por padrão. Usa a síntese de voz do navegador (local). O avatar só fica "falando" entre o início e o fim do áudio.
* **Microfone 🎤:** só abre após o clique; "● Ouvindo" para ao clicar de novo. **Atenção:** no Chrome o reconhecimento de voz pode enviar o áudio a um serviço na nuvem (o app avisa na tela e não grava nada).
* **Personalidade:** `server/persona.ts` (tom e humor) e `ASSISTANT_NAME` no `.env`. As regras de segurança do prompt valem para qualquer persona.

## Ações no Mac (agente local)

`npm run agent` (no Mac) sobe um processo em `127.0.0.1:8788` e imprime um **token novo a cada início**. No painel: **Ações no Mac** → cole o token → Conectar.
* Só 3 ações: **abrir site** (http/https), **abrir pasta** (somente dentro de `AGENT_ALLOWED_ROOTS`, padrão `~/Documents/HoloDesk`; `..` e atalhos que escapam são recusados) e **criar nota** (em `AGENT_NOTES_DIR`; nunca sobrescreve).
* Fluxo: **propor → você vê exatamente o que vai acontecer → Confirmar** (uso único, expira em 60 s). Há log e botão **PARAR**.
* Defesas: token, checagem de `Host` e `Origin` (outros sites e DNS rebinding não conseguem chamar), comandos via `execFile` sem shell.
* O Claude do chat **não** tem acesso ao agente. Texto de e-mail/documento nunca vira ação.
* **Testado:** a lógica de segurança (12 testes, runner simulado) e, **no Mac real** (sessão local do Claude Code): 401 sem token/token errado, pastas fora da permitida recusadas, `open_url` abriu a aba no Chrome, `open_folder` abriu a janela `HoloDesk` no Finder (confirmada pelo nome da janela), `create_note` criou o arquivo e a segunda tentativa não sobrescreveu. **Ainda não testado:** a tela "Ações no Mac" do painel no navegador, câmera/pinça com mão real.
* Não existe teclado/mouse virtual, shell, leitura/apagar arquivos nem e-mail.

## Rosto expressivo e sugestões

* O avatar acompanha com a cabeça/olhos a **mão** (câmera ligada) ou o **mouse**, pisca, mexe a boca só quando há áudio e muda o humor (preocupado se há atrasos). Com um `.glb` que tenha morph targets ARKit (`mouthOpen`, `eyeBlinkLeft/Right`, `mouthSmile`) usa-os; **não testado com `.glb` real**.
* Sugestões (`/api/insights`): regras determinísticas (aguardando há ≥3 dias, prazo vencido, sem responsável). Só leitura, sem IA e sem ação.
* Plano completo e próximos passos: `docs/PLAN.md`.

## Arquitetura

```
src/gesture/   geometry.ts (mapPointer, getPinchRatio, hitTest, suavização) · classifier.ts (histerese) · controller.ts (máquina de estados)
src/camera/    camera.ts (startCamera/stopCamera) · handTracker.ts (MediaPipe, loop sem fila)
src/avatar/    loadAvatar (Three.js + GLTFLoader, placeholder se faltar .glb/WebGL)
server/        projectSource.ts (contrato) · fixtureSource.ts (demo) · trackerSource.ts (REAL, pendente)
               tools.ts (list_projects, get_project validadas) · chat.ts (handleChat: DEMO determinístico / LIVE Messages API)
```

Limiares ajustáveis: `DEFAULT_PINCH` (fecha < 0.28, solta > 0.45, 2 quadros), `DEFAULT_GESTURE` (arraste 12 px, toque ≤ 600 ms), 18 inferências/s.
Rastreio roda na thread principal; se travar a UI, mover para Worker.

## Chat / Claude

`CHAT_MODE=demo` (padrão): sem chave, sem rede. `CHAT_MODE=live` + `ANTHROPIC_API_KEY` no `.env` **do servidor**.
O Claude só vê `list_projects(status?)` e `get_project(projectId)`; o backend valida nome, argumentos e permissão.
Texto de e-mail/documento é tratado como dado. Não existe ferramenta de envio, escrita, shell ou banco genérico.

**"Fazer tudo":** novas capacidades entram uma a uma em `server/tools.ts` (com risco declarado). Escrita/envio devem exigir
confirmação explícita na UI antes de existir. Isso é intencional.

## Cenário Candle (SIMULADO)

Botão "Simular próxima mensagem": 1) surge a pendência "enviar código de barras" com fonte; 2) a atualização "enviado" fecha a
**mesma** tarefa (dedupe por chave), sem duplicar e sem e-mail. Não é integração validada.

## Pendente

Adaptador real do Tracker (`server/trackerSource.ts`), webcam real, chamada real ao Claude, voz/lip-sync, agenda (comece por refresh manual).
