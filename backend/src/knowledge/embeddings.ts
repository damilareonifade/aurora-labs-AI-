/** OpenAI, or any OpenAI-compatible endpoint via EMBEDDING_BASE_URL. */
import { Injectable } from '@nestjs/common';

const BATCH = 100;

@Injectable()
export class Embeddings {
  get model(): string {
    return process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
  }

  async embed(texts: string[]): Promise<number[][]> {
    const base = process.env.EMBEDDING_BASE_URL || 'https://api.openai.com/v1';
    const key = process.env.EMBEDDING_API_KEY || process.env.OPENAI_API_KEY;
    if (!key && !process.env.EMBEDDING_BASE_URL) throw new Error('OPENAI_API_KEY is required for embeddings.');
    const dimension = Number(process.env.EMBEDDING_DIMENSION) || 512;

    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const response = await fetch(`${base.replace(/\/$/, '')}/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${(key || 'local').trim()}` },
        body: JSON.stringify({
          model: this.model,
          input: texts.slice(i, i + BATCH),
          // Only the text-embedding-3 family can shorten its vectors.
          ...(this.model.includes('text-embedding-3') ? { dimensions: dimension } : {}),
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(`embeddings request failed with status ${response.status}`);
      const body = (await response.json()) as { data: { embedding: number[] }[] };
      out.push(...body.data.map((d) => d.embedding));
    }
    if (out.length && out[0].length !== dimension) {
      throw new Error(`The model returns ${out[0].length} dimensions; EMBEDDING_DIMENSION is ${dimension}.`);
    }
    return out;
  }
}
