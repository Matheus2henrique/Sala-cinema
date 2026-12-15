# CineVista — Estrutura do Projeto e Funcionalidades

**Documento explicativo**
**Versão:** 1.0
**Data:** 04/12/2026
**Escopo:** arquitetura do repositório, funcionalidades disponíveis e como elas são implementadas.

---

## 1. Visão geral

O CineVista é uma plataforma de escolha de assentos de cinema com prévia 3D em tempo real. O usuário navega por um catálogo de filmes, escolhe um título e então seleciona a poltrona em um mapa 2D — enquanto uma sala de cinema renderizada em WebGL mostra exatamente o que aquela poltrona "vê" da tela (distância, ângulo e classificação da posição).

**Status atual:** MVP visual demonstrativo. O fluxo de compra é simulado — não há pagamento, reserva ou persistência de dados.

**Stack:**

| Camada | Tecnologia |
|---|---|
| Frontend | React 18 + TypeScript + Vite 6 |
| Cena 3D | Three.js via React Three Fiber + drei |
| Estado | Zustand |
| Ícones | lucide-react |
| Backend | NestJS 10 (esqueleto) |
| Banco | PostgreSQL 16 + Prisma 6 (schema pronto, sem uso) |
| Deploy | GitHub Pages (pacote `gh-pages`) |

---

## 2. Estrutura do repositório

```
cinevista-project/
├── frontend/                      # Aplicação React (o que o usuário vê)
│   ├── public/
│   │   └── .nojekyll              # Evita o processamento do Jekyll no GitHub Pages
│   ├── src/
│   │   ├── main.tsx               # Ponto de entrada: monta <App/> no #root
│   │   ├── App.tsx                # Shell da página + fluxo de etapas + métricas
│   │   ├── styles.css             # Estilização completa (tema escuro)
│   │   ├── components/
│   │   │   ├── MovieCatalog.tsx   # Etapa 1 — grade de filmes
│   │   │   ├── SeatMap.tsx        # Etapa 2 — mapa 2D de assentos
│   │   │   ├── CinemaScene.tsx    # Sala 3D procedural (câmera, giro do olhar, poltronas, piso)
│   │   │   └── Poster.tsx         # Pôster com fallback para iniciais
│   │   ├── store/
│   │   │   └── useCinemaStore.ts  # Estado global (Zustand)
│   │   ├── data/
│   │   │   ├── movies.ts          # Filmes mockados
│   │   │   └── seats.ts           # Layout das 15 fileiras + corredor + geração dos assentos
│   │   └── three/
│   │       ├── config/
│   │       │   └── cinemaConfig.ts  # Fonte única da geometria da sala
│   │       └── utils/
│   │           └── rowGeometry.ts   # Cálculos de altura, Z, câmera e distância
│   ├── index.html
│   ├── vite.config.ts             # base = /Sala-cinema/ (GitHub Pages)
│   └── package.json               # scripts: dev, build, predeploy, deploy
│
├── backend/                       # API NestJS (apenas scaffold)
│   ├── src/
│   │   ├── main.ts                # porta 3001, prefixo /api, CORS
│   │   ├── app.module.ts          # módulo raiz
│   │   └── health.controller.ts   # GET /api/health (único endpoint)
│   ├── prisma/
│   │   └── schema.prisma          # modelo relacional completo (futuro)
│   └── .env.example               # DATABASE_URL, PORT, FRONTEND_ORIGIN
│
├── docker-compose.yml             # PostgreSQL 16 local
├── cinevista-inclinacao-piso-implementacao.md   # Doc técnico da inclinação
├── README.md
└── docs/
    └── ESTRUTURA-E-FUNCIONALIDADES.md           # este documento
```

---

## 3. Fluxo da aplicação (frontend)

O fluxo é controlado por uma máquina de etapas simples no store, com **2 etapas**:

```
┌──────────────┐  selectMovie(id)   ┌──────────────┐
│  'catalogo'  │ ─────────────────► │  'assentos'  │
│  Etapa 01/02 │ ◄───────────────── │  Etapa 02/02 │
└──────────────┘   setStep(voltar)  └──────────────┘
```

- **Etapa 01 — Catálogo:** grade de cards de filmes (`MovieCatalog`).
- **Etapa 02 — Assentos:** painel esquerdo com a cena 3D + painel direito com o mapa 2D (`App.tsx`).

Não há roteador (`react-router`); a troca de etapa é um condicional em `App.tsx` (`step === 'catalogo' ? <MovieCatalog/> : <.../>`).

---

## 4. Funcionalidades e como estão sendo feitas

### 4.1 Estado global (Zustand)

**Arquivo:** `frontend/src/store/useCinemaStore.ts`

Um único store centraliza tudo o que a cena 3D e o mapa 2D precisam compartilhar:

```ts
type Store = {
  step: 'catalogo' | 'assentos'
  movieId: string | null
  selected: string          // id do assento selecionado, ex.: 'D06'
  setStep, selectMovie, setSelected
}
```

- `selectMovie(id)` define o filme **e** já avança para a etapa de assentos (um clique faz as duas coisas).
- `setSelected(id)` **valida o assento antes de aceitar**: procura no array `SEATS` e ignora a seleção se `seat.occupied` for `true`. Essa guarda é o que impede clicar em assento ocupado, tanto no mapa 2D quanto na cena 3D.
- Estado inicial: etapa `catalogo`, assento `D06` (para a cena 3D já abrir com alguma coisa na tela).
- Alguns campos existem só para **atravessar árvores distantes** sem prop drilling: `lookYaw` (escrito pelos botões/setas que moram **fora** do `Canvas`, lido pelo `CameraRig` dentro dele) e `soundOn` (os dois botões de som — o do telão e o da prévia).

**Por que funciona:** o Zustand permite que qualquer componente leia/escreva o mesmo estado sem prop drilling, e só re-renderiza quem realmente usa o valor alterado (seleção `useCinemaStore(s => s.selected)`).

### 4.2 Catálogo de filmes

**Arquivo:** `frontend/src/components/MovieCatalog.tsx` + `frontend/src/data/movies.ts`

- `MOVIES` é um array **mockado** de 2 filmes (Vingadores: Doomsday, Duna Parte 3), cada um com título, gênero, duração, classificação, sinopse, URL de pôster e um objeto `session` fixo (horário, sala, formato).
- O componente renderiza um card por filme; o `onClick` chama `selectMovie(movie.id)`.
- Não há requisição de rede — os dados estão hardcoded.

**Arquivo:** `frontend/src/components/Poster.tsx`

Componente defensivo para imagens externas: mantém um estado `failed`; se o `<img>` disparar `onError` (URL quebrada, sem internet), troca por um card com as iniciais do título. Como os pôsteres vêm de URLs externas, isso evita ícone de imagem quebrada na UI.

### 4.3 Mapa 2D de assentos

**Arquivos:** `frontend/src/data/seats.ts` (dados/geometria) e `frontend/src/components/SeatMap.tsx` (renderização)

**Geração dos dados (`seats.ts`):**

- `ROW_LAYOUT` descreve **15 fileiras (A→O)** mais **uma fileira vazia (o corredor entre C e B)**, e quais colunas visuais cada uma ocupa numa grade de **23 colunas** — a grade é definida pela fileira `O`, que é a mais longe da tela e ocupa as 23 colunas. As larguras variam por fileira, criando o desenho dos corredores, sempre alinhadas à coluna de referência da fileira `O`: fileiras `N`–`I` começam na coluna 2 (15 poltronas + 2 vazios + 4), `H`–`D` começam na coluna 2 (15 + 2 vazios + 2), `C` na coluna 3 (13 + 1 vazio + 3 + 2), `B` na coluna 4 (16 poltronas) e `A` na coluna 5 (13 poltronas, encostando na tela).
- A partir do layout, `SEATS` é gerado programaticamente para cada coluna:
  - `id` = `${row}${number padded}` → `D06`
  - `x` = `(mapColumn - centro) * 0.72` → coordenada 3D derivada **diretamente da coluna do mapa**, garantindo que o que está alinhado visualmente no 2D também fique alinhado no 3D
  - `z` = `getRowZ(rowIndex)` → mesmo cálculo usado pela cena
  - `category` = `row === 'A' ? 'vip' : 'standard'` → **fileira A inteira é VIP**
  - `kind` = na **fileira C**, um array `C_KINDS` alterna `wheelchair` (cadeirante) e `companion` (acompanhante) → **fileira de acessibilidade**
  - `occupied` = pertence a um `Set` de 39 ids fixos → **assentos "vendidos" no protótipo**
- Total: 15 fileiras + 1 corredor, 269 poltronas, todas derivadas de uma única fonte.

**Renderização (`SeatMap.tsx`):**

- `DISPLAY_ROWS` inverte as fileiras (fundo `O` no topo, `A` embaixo encostada na `TELA`) — é a convenção visual dos mapas de cinema.
- A fileira vazia (`AISLE_ROW`) renderiza uma faixa tracejada no lugar das poltronas: é o **corredor entre C e B**. Como ela ocupa uma posição em `ROW_LAYOUT`, o mesmo espaço vira um degrau vazio no piso 3D.
- Os assentos são agrupados num `Map<row, Seat[]>` no nível do módulo (calculado **uma vez**, não a cada render).
- Cada assento é um `<button>` posicionado via `gridColumn: mapColumn + 1` (o `+1` compensa a coluna do rótulo da fileira). O CSS Grid cuida do alinhamento.
- Estados visuais: `occupied` (✕, `disabled`), `chosen` (selecionado), `vip`, `wheelchair` (♿), `companion` (A).
- Toggle **"Exibir Numeração"** (`useState` local) alterna entre mostrar o número do assento ou os símbolos.
- Tooltips/`aria-label` descrevem o assento: `"D06 • VIP • Indisponível"`.
- Legenda e barra "TELA" fecham o contexto espacial.

**Sincronização 2D ↔ 3D:** os dois componentes leem o **mesmo** `selected` do store e escrevem pelo **mesmo** `setSelected`. Como ambos derivam a posição do mesmo array `SEATS` e da mesma `rowGeometry`, a seleção no mapa move a câmera 3D e vice-versa.

### 4.4 Cena 3D (React Three Fiber)

**Arquivo:** `frontend/src/components/CinemaScene.tsx`

É o coração visual. Tudo é **procedural** — nenhuma mesh externa, nenhum arquivo `.glb`.

**a) Geometria e materiais compartilhados (otimização)**

```ts
const GEO = { cushion, back, head, arm, leg, cup }   // criados UMA vez
const bodyMat = (color) => ...                        // cache Map<cor, material>
```

Como há 269 poltronas, cada uma reutiliza as mesmas geometrias e os materiais cacheados por cor — em vez de instanciar 269 cópias da mesma forma.

**b) `<Chair/>` — a poltrona**

Grupo de meshes montado a partir das primitivas: 2 pernas cilíndricas, estofado (`cushion`), encosto inclinado 0,12 rad, encosto de cabeça, 2 braços e 2 porta-copos. A cor é decidida por prioridade:

| Condição | Cor |
|---|---|
| `occupied` | cinza escuro |
| `selected` | vermelho vivo (`#d8384f`) |
| `kind === 'wheelchair'` | azul |
| `kind === 'companion'` | cinza claro |
| `vip` | laranja/cobre |
| padrão | vermelho escuro |

O grupo recebe `onClick` com `e.stopPropagation()` (para não propagar para outros objetos) e chama `setSelected(id)` — **clique na poltrona 3D seleciona o assento**, passando pela mesma guarda de ocupação do store.

**c) `<CameraRig/>` — a "visão do assento" e o giro do olhar**

Executado em `useFrame` (a cada frame):

1. `getViewerCameraPosition(seat)` → posição dos olhos = posição do assento + altura da fileira + 1,15 m.
2. Calcula o alvo suave com **interpolação exponencial**: `ease = 1 - Math.exp(-delta * 4)` → aproximadamente **750 ms para percorrer 95% do caminho**, independente da taxa de frames (não há salco quando a aba perde foco, pois usa `delta`).
3. `camera.position.lerp(desired, ease)` move a câmera — **a posição nunca muda por causa do giro**: ela continua sendo a da poltrona.
4. **Olhar:** `dir = alvo − posição real da câmera` (direção absoluta, sem derivar do quaterrnion — evita deriva acumulada), `dir.applyAxisAngle(WORLD_UP, yaw)` gira em torno do eixo vertical e `camera.lookAt(posição + dir)` aplica.

   O `yaw` é o estado de uma **mola criticamente amortecida** (posição + velocidade) integrado pela **solução fechada** de `e'' + 2ωe' + ω²e = 0`, ou seja, exata em qualquer `delta` — sem artefatos de taxa de quadros e sem overshoot. `ω = followOmega` (60 rad/s) enquanto há entrada e `ω = returnOmega` (6 rad/s) quando o alvo é zero. Como a **velocidade nunca pula**, a volta para a tela nasce sem tranco (herda a velocidade do arrasto), acelera devagar e pousa suave até chegar exatamente a `0`.

Resultado: ao clicar num assento, a câmera **desliza** da posição atual até a posição da nova poltrona, sempre olhando para a tela.

**c.1) `<LookInput/>` + `<LookButtons/>` — giro do olhar para os lados**

Com uma poltrona escolhida, o usuário pode olhar para esquerda/direita — **e só para os lados** (não há pitch: nada de olhar para cima/baixo). O comportamento é **elástico**: o alvo (`lookYaw`, em radianos) só difere de zero enquanto a entrada está sendo segurada; ao soltar, volta a `0` e o olhar retorna suavemente para a tela. Não existe estado persistente.

Entradas **mantidas** (botão ‹ › ou seta ←/→ segurados) não pulam para o limite: o alvo é **rampado devagar** até o fim do lado (`holdRampSpeed`, 1,0 rad/s ≈ 57°/s, ou seja, os 90° em ~1,6 s) e fica parado lá. Soltar devolve o alvo a `0` e a mola faz o retorno elástico até a origem. O arrasto continua sendo direto: é a mão que manda.

As três entram todas no mesmo `lookYaw` do store:

| Entrada | Onde mora | Comportamento |
| --- | --- | --- |
| Arrasto horizontal | `<LookInput/>` — `pointerdown/move/up` no canvas, com `setPointerCapture` | deslocamento × `yawPerPixel` (0,005 rad/px), limitado a ±90° |
| Setas ←/→ | `<LookInput/>` (`keydown`/`keyup`) | segurar **varre devagar** até o limite, soltar volta para a origem; setas opostas se anulam |
| Botões ‹ › | `<LookButtons/>` (fora do `Canvas`) | segurar **varre devagar** até o limite, soltar volta para a origem (idem `Enter`/espaço no botão focado) |

Detalhes importantes:

- **Convenção do sinal**: `lookYaw > 0` = olhar para a **esquerda** — o olhar parte da poltrona em direção à tela (`z` negativo) e a rotação em torno de `+Y` é antihorária vista de cima. Botões ‹ › e setas ←/→ seguem essa convenção via `LOOK_LEFT`/`LOOK_RIGHT`; o **arrasto** é do tipo *grab* (arrastar para a direita move a cena para a direita, logo olha para a esquerda), como em qualquer visor 360°.
- **`lookGesture.moved`** distingue arrasto de clique: acima de `dragThresholdPx` (6 px) a bandeira é levantada e o `onClick` das poltronas é ignorado — sem ela, girar a vista também selecionaria a poltrona por baixo do ponteiro.
- **`lookGesture.dragging`** marca um arrasto **em curso**; enquanto existir, a varredura dos botões/setas fica de fora e não briga com a mão.
- O arrasto **vertical é ignorado** (não há pitch), mas também conta para o limiar — não vira clique acidental.
- **Só com poltrona escolhida**: na vista de cima o `pointerdown` é ignorado e o clique de seleção segue livre.
- `touchAction` do canvas vira `none` **só** enquanto há poltrona escolhida; fora dela a página continua rolando no toque.
- Ao trocar de poltrona, `releaseHold()` solta a entrada mantida e `lookYaw` volta a `0`.
- Botões desabilitados (`.look-btn:disabled`) sem poltrona escolhida; acessíveis por teclado e com `aria-label`.
- O grupo `.look-controls` reúne **três** botões — ‹, › e o de **som do telão** (`.look-btn.sound`, seção 4.4 g), separados por `.look-sep`. O de som é **sempre clicável** e **não** depende de poltrona escolhida: o telão tem vídeo desde o primeiro frame e toca também na vista de cima.
- Limites em `cinemaConfig.viewer.look`: `yawLimitDeg` (90), `yawPerPixel` (0,005), `followOmega` (60 rad/s — colado na mão), `returnOmega` (6 rad/s — volta suave, 95% em ~0,78 s), `holdRampSpeed` (1,0 rad/s — varredura dos botões/setas), `dragThresholdPx` (6 px).
- O telão (`<Html>` do drei) mantém os eventos de ponteiro para o vídeo: um arrasto **começado sobre o trailer** não gira (o iframe fica com o ponteiro). Arrastar no resto da cena, ou usar botões/setas, gira normalmente.

**d) `<Floor/>` — piso em plataformas**

Implementa a "Estratégia B" do doc técnico: um piso frontal plano (da tela até a fileira A), um **degrau por fileira** e um patamar no fundo. A altura de cada degrau vem de `getRowHeight(i)` — **a mesma função usada pelas poltronas e pela câmera**, o que garante que ninguém "flutue" ou "afunde".

**e) `<Auditorium/>` — a sala**

- Luz ambiente + `spotLight` com sombra (projetor) + `pointLight` azul próxima à tela.
- `fog` e cor de fundo `#090b10` dão profundidade ao escuro da sala.
- Parede da tela (caixa), tela (plano claro) e boca de palco.
- Mapeia `SEATS` → `<Chair/>`, usando `getSeatPosition(seat)` para herdar a elevação da fileira.
- Paredes laterais altas o bastante para cobrir a última fileira (2,64 m).
- `ContactShadows` do drei para sombra de contato suave.
- `<LookInput/>` (entrada do giro) e `<CameraRig/>` ao final.

**f) `<CinemaScene/>` — o wrapper**

`<Canvas shadows camera={{position:[0,1.34,4.62], fov:58}} dpr={[1,1.7]}>` com um `Suspense` e um overlay CSS (`scene-vignette`, rótulo "TELA DO CINEMA" e os botões de giro do olhar `LookButtons`).

**g) `<ScreenTrailer/>` — o telão, o player comandável e o som**

O vídeo do YouTube não pode virar textura WebGL (o canvas seria bloqueado por CORS ao desenhar domínio estrangeiro), então o player entra como conteúdo projetado no 3D pelo `<Html transform>` do drei — o CSS3D encaixa o player exatamente no plano da tela, com a mesma perspectiva da câmera.

- **Duas camadas, para nunca haver tela preta**: um `<iframe>` "burro" (`autoplay=1&mute=1&controls=1&enablejsapi=1`) nasce desde o primeiro frame; por cima dele, o `YT.Player` da IFrame API (carregada por `ensureYouTubeApi()`, promessa cacheada) só **assume** o telão quando confirma PLAYING no `onStateChange`. Se a API falhar ou estourar o timeout de 12 s, o iframe segue tocando sozinho.
- **Por que `mute=1`**: autoplay **com som** é bloqueado pelos navegadores — e se fosse bloqueado, o vídeo poderia nem começar. Nascer mudo é o único autoplay confiável; som é sempre decisão do usuário, depois.
- **Som: dois gatilhos, uma fonte de verdade.** O `trailer-sound-btn` (no canto do próprio vídeo) e o `.look-btn.sound` no canto da prévia, ao lado de ‹ ›, apenas **escrevem** `soundOn` na store. Quem aplica no player é o `ScreenTrailer`, num `useLayoutEffect` — que roda **na mesma tarefa do clique**, dentro da ativação do usuário que os navegadores exigem para liberar áudio.
- **Reconciliação**: após o `unMute()`, um `isMuted()` aos 400 ms devolve a verdade do navegador para a store — **só quando a API está no ar e pronta** (`readyRef`, ligado no `onReady`), porque antes disso o player ignora `unMute()` e a checagem mentiria, devolvendo `false` e perdendo o pedido do usuário. Se ele recusar, os dois botões passam a mostrar "desligado" **juntos** — sem dessincronização e sem laço (o `mute()` de volta é idempotente e não reabre a conferência).
- **Dois caminhos de comando (`command()`)**: com o `YT.Player` no ar, manda pela IFrame API; sem ele, manda `postMessage` para o **iframe de fallback** — por isso o iframe carrega `enablejsapi=1&origin=…`. É o que faz o som funcionar mesmo quando a IFrame API não carrega (extensão bloqueando, timeout, incorporação restrita), e o motivo de o botão da prévia ser **sempre clicável** em vez de depender de um flag de "player no ar".
- **`trailerPlaying` ficou local** no `ScreenTrailer`: decide só se o iframe de fallback sai de cena e se a pílula de som aparece no telão — não precisa atravessar árvores.
- **Troca de trailer**: o player é destruído e recriado (sempre com `mute: 1`); o `onReady` reaplica o `soundOn` da store, então a preferência do usuário sobrevive à troca.
- **Rede de segurança**: `controls=1` mantém os controles nativos do YouTube visíveis caso o navegador recuse o `unMute()` vindo de fora do iframe, e `playsinline=1` evita a tela cheia forçada no iOS.

### 4.5 Geometria da sala — fonte única

**Arquivos:** `frontend/src/three/config/cinemaConfig.ts` e `frontend/src/three/utils/rowGeometry.ts`

`cinemaConfig` concentra **todos** os números da sala:

| Parâmetro | Valor | O que controla |
|---|---|---|
| `floor.angleDegrees` | 10° | inclinação do piso em direção ao fundo |
| `floor.rowSpacing` | 1,00 m | distância horizontal entre fileiras |
| `viewer.eyeHeightAboveFloor` | 1,15 m | altura dos olhos acima do piso local |
| `room.firstRowZ` | −4,0 m | Z da fileira A |
| `room.screenPosition` | (0, 3,45; −10,58) | centro da tela (alvo da câmera) |
| `room.halfWidth` | 8,6 m | meia-largura do piso |

`rowGeometry.ts` deriva tudo a partir desses valores:

- `getRowHeight(rowIndex)` = `rowIndex * rowSpacing * tan(10°)` → **elevação progressiva** da fileira A (0) até a O.
- `getRowZ(rowIndex)` = `firstRowZ + rowIndex * rowSpacing` → posição no eixo Z.
- `getSeatPosition(seat)` = `{x, y: getRowHeight, z}` → a poltrona acompanha o degrau.
- `getViewerCameraPosition(seat)` = posição do assento + 1,15 m → a câmera acompanha.
- `getSeatScreenDistance(seat)` = `Vector3.distanceTo(centro da tela)` em **3 dimensões** (x, y, z) → distância real, descontando assentos laterais e a altura da fileira.

> Este é o ponto de arquitetura mais importante do projeto: **mapa 2D, poltronas, piso, câmera e métricas leem a mesma fonte**. Alterar o ângulo em `cinemaConfig` muda tudo junto, sem divergência entre o que o usuário clica e o que ele vê.

### 4.6 Métricas exibidas na UI

**Arquivo:** `frontend/src/App.tsx` (bloco `metrics`)

Calculadas a cada render, a partir do assento selecionado:

- **Distância da tela:** `getSeatScreenDistance(seat)` → metros, com barra de progresso proporcional (escala 0–22 m).
- **Ângulo lateral:** `Math.abs(Math.atan2(seat.x, |seat.z + 10.58|))` convertido para graus → arco tangente entre o deslocamento lateral do assento e a distância até o plano da tela. Barra na escala 0–55°.
- **Classificação:** `angle < 12°` → *Central*; `< 28°` → *Intermediária*; senão *Lateral*. O mesmo critério aparece em dois lugares (métrica e card de seleção) — vale extrair para uma função se evoluir.
- **Preço:** `seat.category === 'vip' ? 48 : 35` → **hardcoded**, ilustrativo.

### 4.7 Card de seleção e "Continuar para pagamento"

No painel direito, um card resume o assento escolhido (id, categoria, fileira, distância, classificação) e um botão **"Continuar para pagamento"** que dispara um `alert()`:

```
Pré-reserva demonstrativa: <filme> · poltrona <id>. A integração de reservas
será implementada na próxima etapa.
```

Ou seja: **o checkout é um placeholder**. Não há chamada de API, não há cálculo de total, não há reserva.

---

## 5. Backend — estado atual

**Arquivo:** `backend/src/` (3 arquivos)

O backend é um **scaffold NestJS** com uma única responsabilidade:

- `main.ts` — cria a app, habilita CORS (`FRONTEND_ORIGIN`, padrão `localhost:5173`), aplica o prefixo global `/api` e escuta em `PORT` (3001).
- `app.module.ts` — módulo raiz registrando apenas o `HealthController`.
- `health.controller.ts` — `GET /api/health` → `{ status: 'ok', service: 'cinevista-api', timestamp }`.

**Não existe:** autenticação, CRUD de filmes/sessões, lógica de reserva, cálculo de preço, pagamento, nem qualquer uso do Prisma.

### 5.1 Schema Prisma (planejamento futuro)

`backend/prisma/schema.prisma` já modela o domínio completo, seguindo a lista "Próximas etapas" do README:

| Modelo | Papel |
|---|---|
| `User` | cliente com `passwordHash` |
| `Movie`, `Cinema`, `Room` | catálogo; `Room` guarda `modelUrl` (futuro GLB) e coordenadas da tela |
| `Seat` | assento físico (fileira, número, x/y/z, categoria) |
| `Session` | filme + sala + horário + idioma + `basePrice` |
| `Reservation` | `status` (PENDING/CONFIRMED/EXPIRED/CANCELLED), `expiresAt`, `total` |
| `ReservationSeat` | ligação reserva↔assento com `price` unitário |
| `Payment` | `provider`, `providerRef`, `amount`, `status` |

O par `expiresAt` + enum de status indica a intenção de **bloqueio temporário transacional**: o assento fica reservado enquanto o pagamento não cai e expira se o cliente desistir.

### 5.2 Frontend ⟷ Backend

**Hoje não há integração.** Nenhum arquivo em `frontend/src` contém `fetch`/`axios` apontando para a porta 3001. O front roda 100% client-side com dados mockados; o backend existe como base para a próxima fase.

---

## 6. Infraestrutura e deploy

### 6.1 Banco de dados (opcional, para o futuro)

```bash
docker compose up -d        # sobe o PostgreSQL 16 (raiz)
cd backend && npx prisma generate && npx prisma migrate dev --name init
```

### 6.2 GitHub Pages

O front está configurado para publicação via pacote `gh-pages`:

- `frontend/package.json`:
  - `predeploy` → `npm run build`
  - `deploy` → `gh-pages -d dist --dotfiles`
- `frontend/vite.config.ts`: `base: '/Sala-cinema/'` (deve ser igual ao nome do repositório)
- `frontend/public/.nojekyll`: impede o Jekyll de processar o build

Para publicar: `cd frontend && npm run deploy`, e no GitHub ativar **Settings → Pages → Deploy from a branch → `gh-pages` / `(root)`**.

---

## 7. Resumo: o que funciona vs. o que é placeholder

| Funcionalidade | Status | Como é feito |
|---|---|---|
| Catálogo de filmes | ✅ funcional | dados mockados em `movies.ts` |
| Mapa 2D de assentos | ✅ funcional | grade CSS derivada de `ROW_LAYOUT` |
| Cena 3D da sala | ✅ funcional | geometria procedural (RoundedBox/cylinders) |
| Sincronia 2D ↔ 3D | ✅ funcional | store Zustand + fonte única `SEATS` |
| Câmera na poltrona | ✅ funcional | `CameraRig` com lerp exponencial (~750 ms) |
| Girar o olhar para os lados | ✅ funcional | yaw elástico no `CameraRig` + `LookInput`/`LookButtons` (±90°) |
| Inclinação do piso | ✅ funcional | `getRowHeight` = `i * 1.0 * tan(10°)` |
| Distância da tela | ✅ funcional | `Vector3.distanceTo` olhos → centro da tela |
| Ângulo/classificação | ✅ funcional | `atan2` com limiares 12°/28° |
| Assentos ocupados | ⚠️ simulado | `Set` de 39 ids fixos |
| Preço (35/48) | ⚠️ simulado | `if` hardcoded em `App.tsx` |
| "Continuar para pagamento" | ⚠️ placeholder | `alert()` |
| Reserva/pagamento | ❌ não existe | schema Prisma pronto, sem código |
| Autenticação | ❌ não existe | `User.passwordHash` apenas no schema |
| Integração front↔API | ❌ não existe | nenhuma chamada de rede no front |

---

## 8. Próximas etapas (definidas no README)

1. Substituir o cenário procedural por modelo autoral Blender (GLB), mantendo IDs/coordenadas dos assentos.
2. Ajustar escala, altura da câmera, lente e inclinação com dimensões reais da sala.
3. Adicionar módulos de API, autenticação e persistência de sessão/reserva.
4. Implementar bloqueio temporário transacional e concorrência por sessão.
5. Integrar pagamento e painel administrativo.

---

## 9. Observações importantes

- A sala 3D é **gerada por geometria no Three.js**; não depende de arquivo externo do Blender.
- Distâncias e ângulos são **estimativas** sobre o modelo demonstrativo — não medições de sala real.
- Os parâmetros de 10° e 1,00 m são iniciais para simulação e **não representam projeto arquitetônico aprovado** (aviso no doc técnico da inclinação).
- O fluxo de compra é demonstrativo: **não cria reservas nem cobra pagamentos**.
- Os pôsteres vêm de URLs externas; o `Poster.tsx` tem fallback caso falhem.
