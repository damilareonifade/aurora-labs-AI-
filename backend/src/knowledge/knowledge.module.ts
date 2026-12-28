import { Module } from '@nestjs/common';
import { Embeddings } from './embeddings';
import { KnowledgeController } from './knowledge.controller';
import { KnowledgeStore } from './knowledge.store';

@Module({
  controllers: [KnowledgeController],
  providers: [KnowledgeStore, Embeddings],
  exports: [KnowledgeStore],
})
export class KnowledgeModule {}
