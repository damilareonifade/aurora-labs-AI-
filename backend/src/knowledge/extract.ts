/** Text out of an uploaded or seeded file. */
export const EXTENSIONS = ['.txt', '.md', '.csv', '.json', '.pdf'];

export async function extractText(extension: string, data: Buffer): Promise<string> {
  if (extension !== '.pdf') return new TextDecoder('utf-8', { fatal: true }).decode(data);
  // unpdf's types do not resolve under this project's module setting, so they are stated here.
  const { extractText: fromPdf, getDocumentProxy } = require('unpdf') as {
    getDocumentProxy(data: Uint8Array): Promise<unknown>;
    extractText(pdf: unknown, options: { mergePages: false }): Promise<{ text: string[] }>;
  };
  const { text } = await fromPdf(await getDocumentProxy(new Uint8Array(data)), { mergePages: false });
  return text.join('\n\n');
}
