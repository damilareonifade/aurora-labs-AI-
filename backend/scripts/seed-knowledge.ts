/**
 * Load backend/knowledge/ into the database: npm run seed:knowledge
 * Safe to run again: each file replaces its earlier copy.
 */
import 'dotenv/config';
import 'reflect-metadata';
import { readdirSync, readFileSync } from 'fs';
import { extname, join } from 'path';
import { AppDataSource } from '../data-source';
import { Embeddings } from '../src/knowledge/embeddings';
import { EXTENSIONS, extractText } from '../src/knowledge/extract';
import { KnowledgeStore } from '../src/knowledge/knowledge.store';

const FOLDER = join(__dirname, '..', 'knowledge');

async function main() {
  await AppDataSource.initialize();
  try {
    const store = new KnowledgeStore(AppDataSource, new Embeddings());
    for (const name of readdirSync(FOLDER).sort()) {
      const extension = extname(name).toLowerCase();
      if (!EXTENSIONS.includes(extension)) continue;
      const text = await extractText(extension, readFileSync(join(FOLDER, name)));
      const result = await store.ingest(name, name, text, { replace: true });
      console.log(`${name} (${result.chunks} chunk(s))`);
    }
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((err) => {
  console.error(`Documents were not loaded: ${err.message}`);
  process.exit(1);
});
