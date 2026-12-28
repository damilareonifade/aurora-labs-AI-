const CHUNK_SIZE = 800;
const CHUNK_OVERLAP = 100;

/** Chunks of at most `size` characters, broken at a paragraph, line or space where possible. */
export function splitText(input: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  const text = input.trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      for (const separator of ['\n\n', '\n', '. ', ' ']) {
        const cut = text.lastIndexOf(separator, end - separator.length);
        if (cut >= start + Math.floor(size / 2)) {
          end = cut + separator.length;
          break;
        }
      }
    }
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
