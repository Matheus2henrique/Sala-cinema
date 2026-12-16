# CineVista — plataforma de escolha de assentos com prévia 3D

O CineVista é um protótipo de bilheteria de cinema: o usuário escolhe um filme,
veja a **sala em 3D** com o **trailer rodando no telão**, escolhe a poltrona no
mapa 2D (sincronizado com a cena 3D) e vê distância, ângulo e preço antes de
continuar para o pagamento.

O projeto tem **frontend** (React + Vite + Three.js) e **backend** (NestJS +
Prisma + PostgreSQL) com um **painel administrativo** onde o admin cria salas,
monta a ordem das poltronas e escolhe o trailer do telão.

```
Filme → Sala 3D + trailer no telão → Mapa de assentos → Resumo do assento
                              ↑
                   Painel admin (#/admin)
              (salas, poltronas, trailer)
```

---

## Como rodar

### Requisitos
- **Node.js 20 ou superior** + npm
- **Docker** (para o PostgreSQL do backend)

### 1. Banco de dados (PostgreSQL via Docker)

Na raiz do projeto:

```bash
docker compose up -d
```

Depois, em `backend/`, gere o client do Prisma e aplique as migrations:

```bash
npx prisma generate
npx prisma migrate dev        # ou: npm run prisma:migrate
```

> **Porta 5433:** o Postgres do Docker publica a porta **5433** no host porque
> a 5432 já é ocupada por outro Postgres instalado na máquina. O
> `DATABASE_URL` em `backend/.env` já aponta para 5433. Se a sua máquina não
> tiver conflito, pode voltar para 5432 no `docker-compose.yml` e no `.env`.

### 2. Backend (API NestJS) — porta 3001

```bash
cd backend
npm install
cp .env.example .env     # já aponta para o Postgres do Docker
npm run start:dev
```

Sanidade: `GET http://localhost:3001/api/health` deve responder
`{"status":"ok", ...}`.

### 3. Frontend (Vite) — porta 5173

Em outro terminal:

```bash
cd frontend
npm run dev
```

Abra o endereço que o Vite imprimir (normalmente
`http://localhost:5173/Sala-cinema/`).

> O caminho `/Sala-cinema/` vem do `base` do Vite, configurado para o GitHub
> Pages.

### Resumo em um bloco só

```bash
docker compose up -d                # raiz: sobe o PostgreSQL
cd backend && npm install && cp .env.example .env
npx prisma generate && npx prisma migrate dev
npm run start:dev                   # terminal 1: API em :3001
cd ../frontend && npm install && npm run dev   # terminal 2: site em :5173
```

---

## Como o projeto funciona

### Fluxo do usuário (bilheteria)

1. **Catálogo** (`MovieCatalog.tsx`) — cards de filmes com horário, sala e
   formato; clicar num filme entra na etapa de assentos.
2. **Sala 3D** (`CinemaScene.tsx`) — a câmera abre na vista de cima da sala
   inteira; ao escolher uma poltrona, desce suavemente até a posição dos
   olhos de quem vai sentar ali. As laterais têm **arandelas up/down**
   (`WallSconces.tsx`): caixa preta rente ao muro, leque de luz laranja
   desenhado em shader e uma `pointLight` por luminária (o interruptor
   `sconce.spill` no `cinemaConfig` desliga o derramamento real).
3. **Trailer no telão** (`ScreenTrailer.tsx`) — um iframe do YouTube é
   projetado no plano da tela em 3D (o vídeo não pode virar textura WebGL por
   CORS; o `Html` do drei encaixa o CSS3D no telão). Roda mudo e em loop
   enquanto o usuário escolhe o assento — o navegador bloqueia autoplay com
   som, mas liberam autoplay mudo; o usuário pode ligar o som nos controles do
   player.
4. **Mapa 2D** (`SeatMap.tsx`) — grade estilo Cinemark com poltronas
   VIP/indisponíveis/acessíveis, sincronizada com a cena 3D (clicar num lado
   atualiza o outro).
5. **Resumo** — distância até a tela, ângulo lateral (central/intermediária/
   lateral), preço por categoria e botão de pagamento (hoje demonstrativo,
   apenas um `alert`).

### Estado global

Todo o estado vive no **Zustand** (`frontend/src/store/useCinemaStore.ts`):
etapa atual (`catalogo` | `assentos`), filme, poltrona escolhida e **a sala
ativa** (`layout`, `seats`, `roomName`, `trailerYoutubeId`).

- **Sem sala ativa** (ou backend offline): valem os dados mockados de
  `frontend/src/data/{movies,seats}.ts` — 15 fileiras, corredor, 269 poltronas.
- **Com sala ativa**: o layout vem do backend e é convertido em `Seat[]` por
  `layoutToSeats()` (`frontend/src/data/roomLayout.ts`), que calcula `x`/`z` a
  partir da ordem das fileiras e das colunas.

### Geometria da sala

A fonte única da geometria é `frontend/src/three/config/cinemaConfig.ts`
(tela, piso, espaçamento de fileiras, inclinação) e
`frontend/src/three/utils/rowGeometry.ts` calcula altura, Z e posição das
olhos por `rowIndex`. **`rowIndex` = posição da fileira no layout** (0 = mais
perto da tela), então reordenar fileiras no admin muda a profundidade na
sala 3D sem tocar em mais nada.

### Backend e persistência

- `backend/src/rooms/` — CRUD de salas (ver rotas abaixo), com validação do
  layout e normalização da URL do YouTube para ID.
- `backend/src/prisma/` — `PrismaModule` global com o `PrismaService`.
- `backend/prisma/schema.prisma` — modelos `Room`, `Seat`, `Session`,
  `Movie`, `Cinema`, `User`, `Reservation`, `Payment`. O campo
  `Room.seatLayout` guarda o JSON do layout editado no painel e
  `Room.isActive` marca a sala em uso (só uma por vez, garantido em
  transação).

**Rotas da API** (prefixo `/api`):

| Método | Rota                       | Uso                                   |
| ------ | -------------------------- | ------------------------------------- |
| GET    | `/health`                  | sanity check                          |
| GET    | `/rooms`                   | lista salas                           |
| GET    | `/rooms/active`            | sala ativa (bilheteria)               |
| POST   | `/rooms`                   | cria sala                             |
| PUT    | `/rooms/:id`               | salva nome, trailer e layout          |
| POST   | `/rooms/:id/activate`      | ativa (desativa as outras)            |
| DELETE | `/rooms/:id`               | exclui                                |

---

## Painel admin (rota secreta)

Com backend e frontend rodando, abra:

```
http://localhost:5173/Sala-cinema/#/admin
```

Não há login: quem conhece a rota acessa. O painel (`AdminPanel.tsx`):

- **Criar salas** — a sala nova nasce com o layout padrão do mapa atual;
- **Reordenar fileiras** — arraste a linha (ou use ↑↓); o topo da lista fica
  mais perto da tela;
- **Modo `Bloquear poltrona`** — clique alterna indisponível/disponível
  (bloqueio manual, não apaga);
- **Modo `Adicionar / remover`** — clique no `+` de uma célula vazia cria a
  poltrona naquele lugar; clique numa poltrona existente remove da sala. A
  fileira é renumerada sozinha (`A01, A02…`);
- **Shift+clique** alterna VIP em qualquer modo;
- **Trailer do telão** — cola a URL do YouTube (ou o ID) com prévia do player;
- **Ativar/excluir salas** — só uma sala fica ativa e é ela que a bilheteria
  usa (layout, nome no card de sessão e trailer no telão).

As edições ficam em rascunho até **Salvar sala**; se a sala salva é a ativa, a
bilheteria recarrega na hora.

---

## Scripts úteis

**Frontend** (`frontend/package.json`):

| Script          | O que faz                                  |
| --------------- | ------------------------------------------ |
| `npm run dev`   | dev server do Vite (`--host 0.0.0.0`)      |
| `npm run build` | `tsc -b && vite build` (type-check + build)|
| `npm run preview` | serve o `dist/` localmente               |
| `npm run deploy`| build + publica no GitHub Pages            |

**Backend** (`backend/package.json`):

| Script                 | O que faz                             |
| ---------------------- | ------------------------------------- |
| `npm run start:dev`    | NestJS em watch na porta 3001         |
| `npm run build`        | compila para `dist/`                  |
| `npm run prisma:generate` | regenera o Prisma Client          |
| `npm run prisma:migrate`  | aplica migrations                  |

---

## Publicar o front no GitHub Pages

```bash
cd frontend
npm run deploy
```

O `predeploy` faz o build e o `deploy` envia `frontend/dist` para a branch
`gh-pages` (o `--dotfiles` publica o `.nojekyll`). Depois, no GitHub:
**Settings → Pages → Build and deployment → Source: Deploy from a branch →
Branch: `gh-pages` / `(root)`**.

O front fica em: `https://matheus2henrique.github.io/Sala-cinema/`

> O `base` do Vite (`frontend/vite.config.ts`) deve continuar igual ao nome do
> repositório. Se o repositório mudar de nome, atualize `base` e faça deploy
> de novo. **Sem backend publicado**, o painel admin e a sala ativa não
> funcionam na página publicada (o front cai nos dados mockados).

---

## Estrutura do projeto

```
cinevista-project/
├── frontend/                  # React + TypeScript + Vite + Three.js
│   └── src/
│       ├── App.tsx            # shell, etapas do fluxo e rota #/admin
│       ├── components/
│       │   ├── MovieCatalog.tsx   # etapa 1: catálogo de filmes
│       │   ├── SeatMap.tsx        # etapa 2: mapa 2D
│       │   ├── CinemaScene.tsx    # sala 3D (câmera, poltronas, piso)
│       │   ├── WallSconces.tsx    # arandelas das laterais (leque em shader)
│       │   ├── ScreenTrailer.tsx  # trailer projetado no telão
│       │   ├── AdminPanel.tsx     # painel admin (#/admin)
│       │   └── Poster.tsx         # pôster com fallback
│       ├── store/useCinemaStore.ts   # estado global (Zustand)
│       ├── api/rooms.ts              # cliente da API de salas
│       ├── data/
│       │   ├── movies.ts        # filmes mockados
│       │   ├── seats.ts         # layout padrão (269 poltronas)
│       │   └── roomLayout.ts    # tipos do layout + conversão p/ Seat[]
│       ├── three/
│       │   ├── config/cinemaConfig.ts   # geometria da sala
│       │   └── utils/{rowGeometry,seatMaterial,singleSeat}.ts
│       └── styles.css          # tema escuro + estilos do admin
├── backend/                  # NestJS + Prisma
│   ├── src/
│   │   ├── main.ts             # CORS, prefixo /api, porta 3001
│   │   ├── app.module.ts
│   │   ├── health.controller.ts
│   │   ├── prisma/             # PrismaModule + PrismaService
│   │   └── rooms/              # controller/service de salas
│   └── prisma/
│       ├── schema.prisma
│       └── migrations/
├── docker-compose.yml       # PostgreSQL 16 (porta 5433)
├── docs/                    # documentação detalhada
└── README.md
```

Mais detalhes em [`docs/ESTRUTURA-E-FUNCIONALIDADES.md`](docs/ESTRUTURA-E-FUNCIONALIDADES.md).

---

## O que já funciona

**Bilheteria**
- Catálogo de filmes com sessão, sala e formato.
- Mapa 2D com 15 fileiras + corredor (269 poltronas), numeração opcional,
  poltronas VIP, indisponíveis, cadeirante e acompanhante.
- Seleção sincronizada entre mapa 2D e cena 3D, com transição suave da câmera.
- Distância até o centro da tela e classificação do ângulo
  (central/intermediária/lateral).
- Trailer no telão (YouTube) em loop mudo, com controles.
- Layout responsivo e identidade visual escura.

**Admin e backend**
- CRUD de salas com validação e ativação exclusiva (transação).
- Editor visual de fileiras e poltronas (arrastar, bloquear, adicionar,
  remover, VIP).
- Escolha do trailer do telão por sala, com prévia.
- A bilheteria consome a sala ativa com fallback para o mock.

**Ainda não existe**
- Login/autenticação (o painel admin é só a rota `#​/admin`).
- Reservas, pagamentos e bloqueio temporário de poltronas (o botão de
  pagamento é demonstrativo).

---

## Próximas etapas

1. Autenticação de admin (JWT) e proteção real da rota admin.
2. Publicar a API e apontar o front para ela via `VITE_API_URL`.
3. Persistir sessões/reservas e bloqueio transacional de poltronas.
4. Integrar pagamento.
5. Substituir a geometria procedural por modelo autoral (GLB), mantendo os
   IDs/coordenadas das poltronas.

---

## Observação sobre a visualização

A sala 3D é gerada por geometria no próprio Three.js (com um GLB opcional de
poltrona); não depende de arquivo externo do Blender. As distâncias e ângulos
são estimativas do modelo demonstrativo, não medições de uma sala real. O
fluxo de compra é demonstrativo: não cria reservas nem cobra pagamentos.

### Solução de problemas

- **`nest start --watch` não recompila** ao salvar (WSL em `/mnt/c` não
  dispara inotify): rode `npm run build` e reinicie o processo.
- **Erro de autenticação no Postgres** (`P1000`): confira se o `DATABASE_URL`
  usa a porta certa (5433) e se o container está no ar: `docker compose ps`.
- **Front sem dados do admin**: o backend precisa estar rodando em `:3001`;
  sem ele, o site segue com o layout mockado normal.
