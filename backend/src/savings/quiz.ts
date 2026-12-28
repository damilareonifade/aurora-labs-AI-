/**
 * "Savings Quest": a short game that matches a customer to a savings package.
 * Each answer gives points to packages; the most points wins. Scoring is here, in code,
 * so the same answers always get the same advice.
 */
import { SAVINGS_PRODUCTS, SavingsCode } from './products';

type Points = Partial<Record<SavingsCode, number>>;
interface Option { id: string; emoji: string; label: string; points: Points; because: string }

const QUESTIONS: { prompt: string; options: Option[] }[] = [
  {
    prompt: 'Level 1: What is this money for?',
    options: [
      { id: 'goal', emoji: '🎯', label: 'Something specific I want to buy or pay for', points: { target: 4 }, because: 'you are saving for something specific' },
      { id: 'rainy', emoji: '☔', label: 'A rainy day', points: { emergency: 4 }, because: 'you want cover for a rainy day' },
      { id: 'grow', emoji: '🌱', label: 'Growing money I will not miss', points: { fixed: 4 }, because: 'you want to grow money you can leave alone' },
      { id: 'aside', emoji: '👛', label: 'Just keeping some money aside', points: { flex: 4 }, because: 'you just want to keep money aside' },
    ],
  },
  {
    prompt: 'Level 2: When might you need it back?',
    options: [
      { id: 'anytime', emoji: '⚡', label: 'Any day, without warning', points: { flex: 3 }, because: 'you may need it any day' },
      { id: 'surprise', emoji: '🚑', label: 'Only if something goes wrong', points: { emergency: 3 }, because: 'you would only touch it if something went wrong' },
      { id: 'date', emoji: '📅', label: 'On a date I already know', points: { target: 3 }, because: 'you know when you will need it' },
      { id: 'later', emoji: '🏔️', label: 'Not for at least three months', points: { fixed: 3 }, because: 'you can wait at least three months' },
    ],
  },
  {
    prompt: 'Level 3: Boss fight! Friends invite you on a surprise trip. Your savings are right there…',
    options: [
      { id: 'dip', emoji: '🏖️', label: 'I would probably dip into them', points: { fixed: 2, target: 1 }, because: 'a lock will protect you from impulse spending' },
      { id: 'emergencyOnly', emoji: '🛡️', label: 'A trip is not an emergency', points: { emergency: 2 }, because: 'you keep safety money for real emergencies' },
      { id: 'freedom', emoji: '🕊️', label: 'I like having the choice', points: { flex: 2 }, because: 'you value being free to choose' },
      { id: 'focus', emoji: '🧘', label: 'Not until my goal is done', points: { target: 2 }, because: 'you stick with a goal' },
    ],
  },
  {
    prompt: 'Level 4: It is payday. What happens?',
    options: [
      { id: 'leftover', emoji: '🍲', label: 'I save whatever is left', points: { flex: 2 }, because: 'what you can save varies' },
      { id: 'bit', emoji: '🪙', label: 'I put a set amount toward my plans', points: { target: 2 }, because: 'you can add to a plan regularly' },
      { id: 'chunk', emoji: '🧊', label: 'I can lock a big chunk and forget it', points: { fixed: 2 }, because: 'you can lock away a lump sum' },
      { id: 'cushion', emoji: '🧺', label: 'I build a cushion first', points: { emergency: 2 }, because: 'you like a cushion first' },
    ],
  },
  {
    prompt: 'Final level: Could you handle a surprise ₦50,000 bill today?',
    options: [
      { id: 'no', emoji: '😬', label: 'No, not yet', points: { emergency: 4 }, because: 'you have no emergency money yet' },
      { id: 'barely', emoji: '😅', label: 'Just about', points: { emergency: 1, flex: 1 }, because: 'your cushion is thin' },
      { id: 'yes', emoji: '😎', label: 'Yes, comfortably', points: { fixed: 2, target: 1 }, because: 'your emergencies are already covered' },
    ],
  },
];

/** What the player sees: no points, so the answers are not given away. */
export function quizQuestions() {
  return QUESTIONS.map((q) => ({
    prompt: q.prompt,
    options: q.options.map(({ id, emoji, label }) => ({ id, emoji, label })),
  }));
}

export interface QuizResult {
  code: SavingsCode;
  name: string;
  match: number; // share of all points that went to the winner, in %
  reasons: string[];
  runnerUp: { code: SavingsCode; name: string };
  scores: Record<SavingsCode, number>;
}

/** One answer id per question, in order. Returns null if they do not fit the questions. */
export function scoreQuiz(answers: string[]): QuizResult | null {
  if (answers.length !== QUESTIONS.length) return null;
  const picked = answers.map((id, i) => QUESTIONS[i].options.find((o) => o.id === id));
  if (picked.some((o) => !o)) return null;

  const scores: Record<SavingsCode, number> = { flex: 0, target: 0, fixed: 0, emergency: 0 };
  for (const option of picked) {
    for (const [code, points] of Object.entries(option!.points)) scores[code as SavingsCode] += points;
  }
  // A tie goes to the package the first answer (what the money is for) points to.
  const purpose = (code: SavingsCode) => picked[0]!.points[code] ?? 0;
  const [best, second] = (Object.keys(scores) as SavingsCode[]).sort(
    (a, b) => scores[b] - scores[a] || purpose(b) - purpose(a),
  );
  const name = (code: SavingsCode) => SAVINGS_PRODUCTS.find((p) => p.code === code)!.name;
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  return {
    code: best,
    name: name(best),
    match: Math.round((scores[best] / total) * 100),
    reasons: picked.filter((o) => o!.points[best]).map((o) => o!.because),
    runnerUp: { code: second, name: name(second) },
    scores,
  };
}
