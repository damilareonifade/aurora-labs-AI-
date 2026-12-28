/** The ask_user "tool": a question put to the PERSON rather than the database. */
export const ASK_USER = 'ask_user';

const MAX_QUESTIONS = 4;
const MAX_OPTIONS = 20;

export interface Question {
  question: string;
  multiSelect: boolean;
  options: { label: string; description: string }[];
}

/** Coerce model-supplied questions into the shape the UI renders. Repairs, rarely rejects. */
export function normaliseQuestions(raw: unknown): Question[] {
  if (!Array.isArray(raw)) return [];
  const questions: Question[] = [];
  for (const entry of raw.slice(0, MAX_QUESTIONS)) {
    const text = String(entry?.question ?? '').trim();
    if (!text) continue;
    const seen = new Set<string>();
    let options: Question['options'] = [];
    for (const option of (Array.isArray(entry.options) ? entry.options : []).slice(0, MAX_OPTIONS)) {
      const data = typeof option === 'object' && option ? option : { label: option };
      const label = String(data.label ?? '').trim();
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      options.push({ label, description: String(data.description ?? '').trim() });
    }
    if (options.length < 2) options = []; // one option is not a choice; ask as free text
    questions.push({ question: text, multiSelect: !!options.length && !!entry.multiSelect, options });
  }
  return questions;
}

/** The same questions as text, so the saved thread reads correctly later. */
export function questionsAsProse(questions: Question[]): string {
  return questions
    .map((q) =>
      [
        `**${q.question}**`,
        ...q.options.map((o) => `- ${o.label}${o.description ? `: ${o.description}` : ''}`),
      ].join('\n'),
    )
    .join('\n\n');
}
