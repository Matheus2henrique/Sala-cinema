import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base precisa corresponder ao nome do repositório no GitHub Pages:
// https://<usuario>.github.io/Sala-cinema/
export default defineConfig({
  base: '/Sala-cinema/',
  plugins: [react()],
})
