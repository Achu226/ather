import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, instantAnswer, tierOf } from '../src/main/services/router.js';

test('tier 1: questions answered from saved data', () => {
  for (const [q, intent] of [
    ['What are my priorities?', 'priorities'], ['my top 3', 'priorities'], ['What are my priorities for today?', 'priorities'],
    ['show me my tasks for today', 'priorities'], ["what's on my calendar today?", 'calendar'], ["what's on today", 'calendar'],
    ["what's on my schedule today", 'calendar'], ['what are my reminders', 'reminders'], ['What time is it?', 'time'],
    ["what's the date today?", 'date'], ['what day is it', 'date'],
  ]) assert.deepEqual(classify(q), { tier: 1, intent }, q);
});

test('commands and open questions are never answered instantly', () => {
  for (const q of ['Remind me to drink water at 9 pm', 'add a task to call mom today', 'plan my day', 'cancel my reminders',
    'delete my tasks for today', 'what is the time complexity of quicksort', 'Explain why the sky is blue.',
    'What is the capital of France?', 'schedule a meeting today at 5', 'make my top 3 for today', ''])
    assert.equal(classify(q).tier, null, q);
});

test('tier 3: asking for Claude Code or Codex', () => {
  assert.deepEqual(classify('fix the login bug in claude code'), { tier: 3, intent: 'terminal' });
  assert.deepEqual(classify('open codex in my project'), { tier: 3, intent: 'terminal' });
  assert.equal(tierOf({ key: 'agent', agent: true }), 3);
  assert.equal(tierOf({ key: 'builder', agent: true, builder: true }), 3);
  assert.equal(tierOf({ key: 'fast' }), 2);
});

test('instant answers come only from saved data', async () => {
  const now = new Date('2026-12-03T10:00:00');
  const data = {
    tasks_query: ({ when }) => (when === 'overdue' ? [{ title: 'Pay rent', due: '2026-12-01' }] : [{ title: 'Submit DBMS assignment', due: '2026-12-03T17:00' }]),
    calendar_query: () => [{ title: 'Physio', start: '2026-12-03T15:00' }, { title: 'Exam', start: '2026-12-05T09:00' }],
    reminders_query: () => [{ text: 'Drink water', at: '2026-12-03T21:00' }],
  };
  const run = async (name, args) => data[name](args);
  const p = await instantAnswer('priorities', { run, now });
  assert.match(p, /Pay rent \(overdue\) and Submit DBMS assignment \(due 5:00 pm\)/);
  assert.match(p, /Physio at 3:00 pm/);
  assert.doesNotMatch(p, /Exam/);
  assert.match(p, /Drink water at 9:00 pm/);
  // The Top 3 written in today's daily note comes first.
  assert.match(await instantAnswer('priorities', { run, now, top3: '1. Finish slides\n2. Call bank\n- Gym' }), /^Your top 3 for today: Finish slides, Call bank and Gym\./);
  assert.equal(await instantAnswer('calendar', { run, now }), 'On your calendar: Physio at 3:00 pm.');
  assert.match(await instantAnswer('date', { run, now }), /Thursday.*3 December 2026/);
  const empty = async (name) => [];
  assert.equal(await instantAnswer('priorities', { run: empty, now }), 'Nothing is due today.');
});
