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
- `backend/`: API NestJS inicial com endpoint de saúde.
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
