// The router ("Jev" in Jarvis OS): sorts each request into a tier before any model runs. It does not write answers.
//   Tier 1: rules + saved data, no AI at all (instant): "what are my priorities?", "what time is it?"
//   Tier 2: a small, fast model answers (Maya's fast / smart / coder / deep modes).
//   Tier 3: real work: an agent plans and does several steps, the Builder writes software, or a coding terminal opens.
// Tier 1 is decided by rules (well under a millisecond); tiers 2 and 3 come from the model choice Maya already makes.

// A request that asks Maya to do or change something is never answered from saved data alone.
const ACTION = /^\W*(please |can you |could you )?(add|create|set|delete|remove|cancel|move|change|update|mark|schedule|book|send|make|write|plan|save|open|play|call|clear)\b|\bremind me\b/i;

/** Tier 1 questions, each answered by instantAnswer from what is already saved. Exported for tests. */
export const INSTANT = [
  ['priorities', /\b(what('?s| is| are)|tell me|show( me)?|read( me)?|list|give me)\b.{0,20}\b(my )?(priorities|top (3|three)|to-?do list|tasks?)\b.{0,15}\b(today|now)\b|^\W*(what are )?my (priorities|top (3|three))( for today| today)?\W*$/i],
  ['calendar', /\b(what('?s| is)|anything)\b.{0,6}\bon (my )?(calendar|schedule|timetable)?\s*(for )?today\b|\bwhat('?s| is) on today\b|\bmy (calendar|schedule) (for )?today\b/i],
  ['reminders', /\b(what are|show( me)?|list|read( me)?)\b.{0,6}\bmy reminders\b|^\W*my reminders\W*$/i],
  ['time', /^\W*(what('?s| is) the )?time( is it)?( now)?\W*$|^\W*what time is it( now)?\W*$/i],
  ['date', /^\W*(what('?s| is) )?(today'?s date|the date( today)?|what day is (it|today))\W*$|^\W*what('?s| is) the date( today)?\W*$/i],
];

const TERMINAL = /\b(in|with|using|open|start)\b.{0,12}\b(claude code|codex)\b/i;

/** Which tier a request goes to before the model is chosen: { tier: 1, intent } or { tier: null }. Pure; exported for tests. */
export function classify(text = '') {
  const t = String(text).trim();
  if (!t || t.length > 120) return { tier: null };
  if (TERMINAL.test(t)) return { tier: 3, intent: 'terminal' };
  if (ACTION.test(t)) return { tier: null };
  for (const [intent, re] of INSTANT) if (re.test(t)) return { tier: 1, intent };
  return { tier: null };
}

/** Tier of a model choice from pickModel: real work (agent, builder) is tier 3, everything else tier 2. */
export const tierOf = (choice) => (choice?.agent || choice?.builder ? 3 : 2);

export const TIER_LABEL = { 1: 'Tier 1 · instant, from your saved data', 2: 'Tier 2 · quick answer', 3: 'Tier 3 · real work' };

const clock = (iso) => (iso && iso.length > 10 ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
const listOf = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/**
 * The tier 1 answer, built only from saved data. run(name, args) runs one of Maya's tools; top3 is the "Top 3"
 * the user (or Plan Today) wrote in today's daily note, if any. Exported for tests.
 */
export async function instantAnswer(intent, { run, top3 = '', now = new Date() }) {
  const today = now.toLocaleDateString('en-CA');
  if (intent === 'time') return `It's ${now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`;
  if (intent === 'date') return `Today is ${now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`;
  if (intent === 'reminders') {
    const r = (await run('reminders_query', {})).slice(0, 5);
    return r.length ? `Your next reminders: ${listOf(r.map((x) => `${x.text}${clock(x.at) ? ` at ${clock(x.at)}` : ''}${x.at?.slice(0, 10) !== today ? ` on ${x.at?.slice(0, 10)}` : ''}`))}.` : 'You have no reminders coming up.';
  }
  const events = (await run('calendar_query', { from: today, to: today })).filter((e) => String(e.start).slice(0, 10) === today);
  const eventText = events.length ? `On your calendar: ${listOf(events.slice(0, 4).map((e) => `${e.title || e.name}${clock(e.start) ? ` at ${clock(e.start)}` : ''}`))}.` : '';
  if (intent === 'calendar') return eventText || 'Nothing is on your calendar today.';
  // priorities
  const lines = String(top3).split('\n').map((l) => l.replace(/^\s*(\d+[.)]|[-*])\s*/, '').trim()).filter(Boolean).slice(0, 3);
  const tasks = [...await run('tasks_query', { when: 'overdue' }), ...await run('tasks_query', { when: 'today' })];
  const due = tasks.slice(0, 3).map((t) => `${t.title}${t.due?.slice(0, 10) < today ? ' (overdue)' : clock(t.due) ? ` (due ${clock(t.due)})` : ''}`);
  const reminders = (await run('reminders_query', {})).filter((r) => r.at?.slice(0, 10) === today).slice(0, 2);
  const parts = [];
  if (lines.length) parts.push(`Your top ${lines.length} for today: ${listOf(lines)}.`);
  else if (due.length) parts.push(`Your top priorities today: ${listOf(due)}.`);
  else parts.push('Nothing is due today.');
  if (lines.length && due.length) parts.push(`Due today: ${listOf(due)}.`);
  if (eventText) parts.push(eventText);
  if (reminders.length) parts.push(`Reminders: ${listOf(reminders.map((r) => `${r.text} at ${clock(r.at)}`))}.`);
  return parts.join(' ');
}
