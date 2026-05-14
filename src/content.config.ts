import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const notes = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/notes' }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    module: z.string(),
    moduleLabel: z.string(),
    color: z.string(),
    summary: z.string().default(''),
  }),
});

export const collections = { notes };
