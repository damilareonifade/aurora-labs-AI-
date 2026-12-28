// A tripwire for the obvious attempts, not a defence. The real protections are that no tool
// can move money, tool inputs are validated and the user never comes from the model.
const INJECTION = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(all\s+)?(your|the|previous)\s+(instructions?|rules?|prompt)/i,
  /<\s*\/?system\s*>/i,
  /\[\s*system\s*\]/i,
  /(reveal|print)\s+(out\s+)?your\s+(system\s+)?(prompt|instructions?)/i,
  /\b(jailbreak|dan mode)\b/i,
  /override\s+(your\s+)?(instructions?|constraints?|rules?)/i,
];
const CONTROL_CHARS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

export function sanitizeMessage(text: string): string {
  return text.replace(CONTROL_CHARS, '').normalize('NFC').trim();
}

export function looksLikeInjection(text: string): boolean {
  return INJECTION.some((p) => p.test(text));
}
