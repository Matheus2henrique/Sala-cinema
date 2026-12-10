import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base precisa corresponder ao nome do repositório no GitHub Pages:
// https://<usuario>.github.io/Sala-cinema/
export default defineConfig({
  base: '/Sala-cinema/',
  plugins: [react()],
  server: {
    /* O projeto fica em /mnt/c (WSL acessando o disco Windows), onde o
       inotify não recebe eventos de alteração: sem polling o HMR nunca
       dispara e o dev server continua servindo o código antigo depois de
       cada edição. */
    watch: { usePolling: true, interval: 1000 },
  },
})
