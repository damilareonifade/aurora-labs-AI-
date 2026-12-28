/**
 * Removes personal data by pattern, at three levels:
 *
 *   redactSecrets  cards, BVN/NIN, passwords, PINs, keys. Nothing needs these, so they are
 *                  removed before the model, the database or logs.
 *   redact         the above plus emails and phone numbers. For saved chats.
 *   redactForLog   the above plus account numbers, which chats need but logs do not.
 *
 * Patterns catch usual formats, not names, addresses or unusual spellings.
 */
function luhn(digits: string): boolean {
  let total = 0;
  [...digits].reverse().forEach((d, i) => {
    const n = Number(d) * (i % 2 ? 2 : 1);
    total += n > 9 ? n - 9 : n;
  });
  return total % 10 === 0;
}

const SECRETS: [RegExp, (match: string, prefix: string) => string][] = [
  [/(?<![\d+])\d(?:[ -]?\d){12,18}(?!\d)/g, (m) => (luhn(m.replace(/\D/g, '')) ? '[card number removed]' : m)],
  [/\b((?:bvn|nin|national id(?:entity)?)(?:\s*(?:number|no\.?|#))?\s*(?:is|:|=)?\s*)\d{11}(?!\d)/gi,
    (_m, prefix) => `${prefix}[ID number removed]`],
  // A bare 11-digit number that is not a phone number (070.., 080.., 090..) or a round sum.
  [/(?<![\d+,.₦-])(?!0[789][01])(?!\d{5}0{6})\d{11}(?![\d,-])/g, () => '[ID number removed]'],
  [/\b((?:password|passcode|pin|otp|cvv|cvc)\b\s*(?:is|:|=)\s*)(?=\S*[\d!@#$%^&*])\S+/gi,
    (_m, prefix) => `${prefix}[secret removed]`],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, () => '[key removed]'],
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?<![\d₦,.])(?:\+\d{1,3}(?:[ ().-]{0,2}\d){7,12}|0[789][01](?:[ .-]?\d){8})(?!\d)/g;

export function redactSecrets(text: string): string {
  return SECRETS.reduce((out, [pattern, replace]) => out.replace(pattern, replace), text);
}

export function redact(text: string): string {
  return redactSecrets(text).replace(EMAIL, '[email removed]').replace(PHONE, '[phone removed]');
}

export function redactForLog(text: string): string {
  return redact(text ?? '').replace(/(?<![\d-])\d{6}(\d{4})(?![\d-])/g, '******$1');
}
