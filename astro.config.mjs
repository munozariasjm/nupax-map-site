import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@astrojs/tailwind';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { remarkWikilinks } from './src/lib/remark-wikilinks.mjs';

export default defineConfig({
  site: 'https://nupax-map.vercel.app',
  integrations: [
    react(),
    tailwind({ applyBaseStyles: false }),
  ],
  markdown: {
    remarkPlugins: [remarkMath, remarkWikilinks],
    rehypePlugins: [[rehypeKatex, { strict: false, throwOnError: false }]],
    shikiConfig: {
      theme: 'github-dark-dimmed',
    },
  },
  vite: {
    ssr: {
      noExternal: ['react-force-graph-2d'],
    },
  },
});
