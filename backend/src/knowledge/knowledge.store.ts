/** The knowledge base on pgvector: chunk, embed, store, and hybrid search. */
import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { redactSecrets } from '../assistant/safety/pii';
import { splitText } from './chunk';
import { Embeddings } from './embeddings';

const RRF_K = 60; // reciprocal rank fusion constant

export interface Passage {
  content: string;
  title: string;
  source: string;
}

// Two rankings merged by reciprocal rank fusion: meaning (vector distance) and keywords
// (ts_rank). Ranks are fused because the two scores are on different scales.
// $1 vector, $2 model, $3 query, $4 candidates, $5 hybrid, $6 top k
const SEARCH = `
  WITH semantic AS (
    SELECT id, row_number() OVER (ORDER BY embedding <=> $1::vector) AS rank
    FROM chunks WHERE embedding_model = $2
    ORDER BY embedding <=> $1::vector LIMIT $4
  ),
  q AS (SELECT replace(plainto_tsquery('english', $3)::text, '&', '|')::tsquery AS query),
  keyword AS (
    SELECT c.id, row_number() OVER (ORDER BY ts_rank(c.tsv, q.query) DESC, c.id) AS rank
    FROM chunks c, q
    WHERE $5::boolean AND c.embedding_model = $2 AND c.tsv @@ q.query
    ORDER BY rank LIMIT $4
  ),
  fused AS (
    SELECT id, coalesce(1.0 / (${RRF_K} + s.rank), 0) + coalesce(1.0 / (${RRF_K} + k.rank), 0) AS score
    FROM semantic s FULL JOIN keyword k USING (id)
  )
  SELECT c.content, d.title, d.source
  FROM fused
  JOIN chunks c ON c.id = fused.id JOIN documents d ON d.id = c.document_id
  ORDER BY fused.score DESC, c.id LIMIT $6`;

const vector = (values: number[]) => `[${values.join(',')}]`;

@Injectable()
export class KnowledgeStore {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly embeddings: Embeddings,
  ) {}

  /** With replace, earlier copies from the same source go in the same transaction. */
  async ingest(title: string, source: string, text: string, { replace = false } = {}) {
    const chunks = splitText(redactSecrets(text.replace(/\0/g, '')));
    if (!chunks.length) throw new UnprocessableEntityException('The document contains no text.');
    const vectors = await this.embeddings.embed(chunks);
    return this.dataSource.transaction(async (db) => {
      if (replace) await db.query('DELETE FROM documents WHERE source = $1', [source]);
      const [{ id }] = await db.query('INSERT INTO documents (title, source) VALUES ($1, $2) RETURNING id', [
        title, source,
      ]);
      for (let i = 0; i < chunks.length; i++) {
        await db.query(
          'INSERT INTO chunks (document_id, content, embedding, embedding_model) VALUES ($1, $2, $3::vector, $4)',
          [id, chunks[i], vector(vectors[i]), this.embeddings.model],
        );
      }
      return { documentId: id as string, title, chunks: chunks.length };
    });
  }

  /** Best match first. */
  async search(query: string): Promise<Passage[]> {
    const clean = redactSecrets(query);
    const [embedded] = await this.embeddings.embed([clean]);
    const topK = Number(process.env.RETRIEVAL_TOP_K) || 5;
    return this.dataSource.query(SEARCH, [
      vector(embedded), this.embeddings.model, clean, topK * 4,
      process.env.ENABLE_HYBRID_SEARCH !== 'false', topK,
    ]);
  }

  listDocuments() {
    return this.dataSource.query(`
      SELECT d.id, d.title, d.source, d.created_at AS "createdAt", count(c.id)::int AS chunks
      FROM documents d LEFT JOIN chunks c ON c.document_id = d.id
      GROUP BY d.id ORDER BY d.created_at DESC LIMIT 200`);
  }

  async deleteDocument(id: string): Promise<void> {
    // For DELETE, the Postgres driver answers [rows, affected count].
    const [, count] = await this.dataSource.query('DELETE FROM documents WHERE id = $1', [id]);
    if (!count) throw new NotFoundException('Document not found.');
  }
}
