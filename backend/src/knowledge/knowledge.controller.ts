/** Knowledge-base ingestion and document management. Staff only. */
import {
  BadGatewayException, Body, Controller, Delete, Get, HttpCode, HttpException, HttpStatus, Logger,
  Param, ParseUUIDPipe, PayloadTooLargeException, Post, UnprocessableEntityException,
  UnsupportedMediaTypeException, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { basename, extname } from 'path';
import { AdminKeyGuard } from './admin-key.guard';
import { EXTENSIONS, extractText } from './extract';
import { IngestTextDto, MAX_TEXT_CHARS, SearchDto } from './knowledge.dto';
import { KnowledgeStore } from './knowledge.store';

const maxUploadBytes = () => (Number(process.env.MAX_UPLOAD_SIZE_MB) || 10) * 1024 * 1024;

@UseGuards(AdminKeyGuard)
@Controller('knowledge')
export class KnowledgeController {
  private readonly logger = new Logger(KnowledgeController.name);

  constructor(private readonly store: KnowledgeStore) {}

  @Post('text')
  ingestText(@Body() dto: IngestTextDto) {
    return this.guarded(() => this.store.ingest(dto.title, 'text', dto.text));
  }

  @Post('file')
  // The hard cap stops an oversized upload early; MAX_UPLOAD_SIZE_MB is checked below.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024, files: 1 } }))
  async ingestFile(@UploadedFile() file?: Express.Multer.File) {
    const name = basename(file?.originalname ?? '').slice(-200);
    const extension = extname(name).toLowerCase();
    if (!file || !EXTENSIONS.includes(extension)) {
      throw new UnsupportedMediaTypeException(`Send a file of type: ${EXTENSIONS.join(', ')}.`);
    }
    if (file.size > maxUploadBytes()) throw new PayloadTooLargeException('The file is too large.');
    const text = await extractText(extension, file.buffer).catch(() => {
      throw new UnprocessableEntityException('Could not read text from this file.');
    });
    if (text.length > MAX_TEXT_CHARS) {
      throw new PayloadTooLargeException(`Document is over ${MAX_TEXT_CHARS} characters. Split it.`);
    }
    return this.guarded(() => this.store.ingest(name, name, text));
  }

  /** The passages the assistant would read for this query, best first. */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  search(@Body() dto: SearchDto) {
    return this.guarded(() => this.store.search(dto.query));
  }

  @Get('documents')
  list() {
    return this.store.listDocuments();
  }

  @Delete('documents/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.store.deleteDocument(id);
  }

  private async guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.error((err as Error).message);
      throw new BadGatewayException('Could not embed, store or search. Check the embedding settings.');
    }
  }
}
