import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir:'./e2e', testMatch:['checkout-unificado.spec.ts','caja-almacen.spec.ts','carrito-ligero.spec.ts'], fullyParallel:false, use:{baseURL:'http://127.0.0.1:5180',viewport:{width:1440,height:1000},trace:'retain-on-failure'}, webServer:{command:'npm run dev -- --host 127.0.0.1 --port 5180 --strictPort',url:'http://127.0.0.1:5180',reuseExistingServer:false,
  // El fixture intercepta todo *.supabase.co. La clave es falsa a propósito: si algo escapara,
  // la base lo rechaza. Estas variables ganan sobre cualquier .env.local.
  env:{ VITE_POS_MODE:'supabase', VITE_SUPABASE_URL:'https://zxoxougwgstrarwymlvd.supabase.co', VITE_SUPABASE_ANON_KEY:'e2e-anon-key' } } })
