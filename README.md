# CineVista — plataforma de escolha de assentos com prévia 3D

MVP visual inspirado no fluxo do vídeo de referência. O frontend já contém mapa de assentos interativo, sala 3D procedural, câmera posicionada conforme a poltrona, transição suave, cálculo aproximado da distância à tela e leitura de ângulo lateral/central.

## Requisitos
- Node.js 20 ou superior
- npm
- Docker (para o PostgreSQL, quando for utilizar o backend)

## Executar o frontend
```bash
cd frontend
npm install
npm run dev
```
Abra o endereço informado pelo Vite (normalmente http://localhost:5173).

## Publicar o front no GitHub Pages
O front já está configurado para publicação via pacote `gh-pages` (branch `gh-pages` do repositório).

```bash
cd frontend
npm install
npm run deploy
```

O script `predeploy` faz o build (`tsc -b && vite build`) e o `deploy` envia o conteúdo de `frontend/dist` para a branch `gh-pages` (o `--dotfiles` garante a publicação do `.nojekyll`).

Depois, no GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `gh-pages` / `(root)`**.

O front ficará em: `https://matheus2henrique.github.io/Sala-cinema/`

> O `base` do Vite (`frontend/vite.config.ts`) deve continuar igual ao nome do repositório. Se o repositório mudar de nome, atualize `base` e faça novo deploy.

## Executar a API
```bash
cd backend
npm install
cp .env.example .env
npm run start:dev
```
A API disponibiliza `GET http://localhost:3001/api/health`.

## Banco de dados
Na raiz do projeto:
```bash
docker compose up -d
```
Depois, em `backend/`:
```bash
npx prisma generate
npx prisma migrate dev --name init
```
> O Postgres do Docker publica a porta **5433** no host (a 5432 já é ocupada por
> outro Postgres instalado na máquina). O `DATABASE_URL` em `backend/.env` já
> aponta para 5433.

## Painel admin (rota secreta)
Com o backend (`npm run start:dev`) e o frontend rodando, abra:

```
http://localhost:5173/Sala-cinema/#/admin
```

O painel não tem login: quem conhece a rota acessa. Nele é possível:
- **Criar salas** (elas nascem com o layout padrão do mapa atual);
- **Reordenar as fileiras** arrastando (ou com as setas ↑↓) — o topo da lista
  fica mais perto da tela e define a profundidade das poltronas na sala 3D;
- **Bloquear poltronas** (modo *Bloquear poltrona*): clique alterna
  indisponível/disponível — é um bloqueio manual, não uma exclusão;
- **Adicionar e remover poltronas** (modo *Adicionar / remover*): clique no
  `+` de uma célula vazia cria a poltrona naquele lugar; clique numa poltrona
  existente apaga da sala. As poltronas da fileira são renumeradas
  automaticamente (A01, A02…);
- **Shift+clique** alterna a categoria VIP em qualquer modo;
- **Escolher o trailer do telão** colando a URL do YouTube (ou o ID);
- **Ativar uma sala** — só uma fica ativa por vez e é ela que a bilheteria
  usa (layout, nome no card de sessão e trailer no telão).

As edições ficam em rascunho até clicar em **Salvar sala**; se a sala editada
é a ativa, a bilheteria recarrega na hora.

Enquanto nenhuma sala está ativa (ou o backend está offline), a bilheteria
segue com o layout mockado original.

## O que já funciona no frontend
- Mapa com 8 fileiras e 12 assentos por fileira.
- Seleção sincronizada entre mapa 2D e ambiente 3D.
- Assentos ocupados bloqueados no protótipo.
- Câmera virtual posicionada no assento selecionado.
- Transição suave entre assentos com interpolação de posição e orientação.
- Distância aproximada da posição dos olhos até o centro da tela.
- Indicador de ângulo lateral e classificação central/intermediária/lateral.
- Categorias padrão e VIP, com valores ilustrativos.
- Layout responsivo e identidade visual escura.

## Estrutura
- `frontend/`: React + TypeScript + Vite + React Three Fiber.
- `frontend/src/components/AdminPanel.tsx`: painel admin (rota `#/admin`).
- `backend/`: API NestJS com health, CRUD de salas e Prisma.
- `backend/prisma/schema.prisma`: modelo relacional inicial.
- `docker-compose.yml`: PostgreSQL local.

## Próximas etapas
1. Substituir o cenário procedural por um modelo de sala autoral Blender (GLB), mantendo os IDs/coordenadas dos assentos.
2. Ajustar escala, altura da câmera, lente e inclinação usando dimensões reais da sala.
3. Adicionar módulos de API, autenticação e persistência de sessão/reserva.
4. Implementar bloqueio temporário transacional e concorrência por sessão.
5. Integrar pagamento e painel administrativo.

## Observação sobre a visualização
A sala 3D desta primeira versão é gerada por geometria no próprio Three.js; não depende de um arquivo externo do Blender. As distâncias e ângulos são estimativas baseadas no modelo demonstrativo, não medições de uma sala real. O fluxo de compra é demonstrativo e ainda não cria reservas nem cobra pagamentos.
