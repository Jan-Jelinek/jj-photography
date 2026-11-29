// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from "@tailwindcss/vite";
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  integrations: [mdx(), sitemap()],
  vite: {    
    plugins: [tailwindcss()],  
    server: { proxy: { "/api": "http://localhost:8787" } },
  },
  site: 'https://jj.photography',
});