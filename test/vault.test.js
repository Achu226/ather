import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createVault, setSection, getSection, slug } from '../src/main/services/vault.js';
import { vaultTools } from '../src/main/tools/vault.js';

process.env.ATHER_DATA = mkdtempSync(join(tmpdir(), 'maya-vault-data-'));
const { openStore: createStore } = await import('../src/main/store.js');
const { parseSkillMarkdown, skillToMarkdown, syncSkillFiles, matchSkill } = await import('../src/main/services/skills.js');

const fresh = () => { const d = mkdtempSync(join(tmpdir(), 'maya-vault-')); return { dir: d, vault: createVault({ root: () => d }) }; };
const tool = (name) => vaultTools.find((t) => t.name === name);

test('sections of a Markdown note are replaced one at a time', () => {
  const md = '# 2026-12-03\n\n## Plan\n\nold plan\n\n## Top 3\n\n1. a\n\n## Mine\n\nmy own words\n';
  const out = setSection(md, 'Plan', 'new plan');
  assert.equal(getSection(out, 'Plan'), 'new plan');
  assert.equal(getSection(out, 'Top 3'), '1. a');
  assert.equal(getSection(out, 'Mine'), 'my own words');
  assert.equal(getSection(setSection(md, 'Schedule', '9:00 study'), 'Schedule'), '9:00 study');
  assert.equal(slug('Deep Research: AI agents!'), 'deep-research-ai-agents');
});

test('daily note: plan sections, a log of every request, tier counts', async () => {
  const { dir, vault } = fresh();
  const services = { vault };
  await tool('daily_plan_save').run({ plan: 'Study, then rest', schedule: '9:00 DBMS\n10:00 break', top3: ['Submit DBMS', 'Call bank', 'Walk'] }, { services });
  vault.logRequest({ text: 'what are my priorities', tier: 1, intent: 'priorities' });
  vault.logRequest({ text: 'my password is hunter2!Xy9', tier: 2 });
  vault.logRequest({ text: 'build me a counter page', tier: 3 });
  const today = await tool('vault_today').run({}, { services });
  assert.equal(today.top3, '1. Submit DBMS\n2. Call bank\n3. Walk');
  assert.match(today.schedule, /9:00 DBMS/);
  assert.deepEqual(today.tiers, { 1: 1, 2: 1, 3: 1 });
  assert.match(today.log, /Tier 1 \(priorities\) · what are my priorities/);
  assert.match(today.log, /Tier 2 · \(private request\)/);
  assert.doesNotMatch(readFileSync(join(dir, today.file), 'utf8'), /hunter2/);
  for (const f of ['inbox', 'projects', 'content', 'wiki', 'daily', 'reports', 'skills', 'README.md']) assert.ok(existsSync(join(dir, f)), f);
});

test('notes and reports are added, never overwritten, and stay inside the vault', async () => {
  const { dir, vault } = fresh();
  const services = { vault };
  const a = await tool('report_save').run({ title: 'Intel brief', markdown: '- item', kind: 'intel' }, { services });
  const b = await tool('report_save').run({ title: 'Intel brief', markdown: '- other' }, { services });
  assert.notEqual(a.file, b.file);
  assert.match(b.file, /^reports\/\d{4}-\d\d-\d\d-intel-brief-2\.md$/);
  const n = await tool('vault_note').run({ title: 'Idea', text: 'A talking calendar' }, { services });
  assert.match(n.file, /^inbox\//);
  assert.deepEqual((await tool('vault_search').run({ query: 'talking calendar' }, { services })).map((h) => h.file), [n.file]);
  assert.match((await tool('vault_read').run({ file: n.file }, { services })).text, /talking calendar/);
  assert.throws(() => tool('vault_read').run({ file: '../../Windows/win.ini' }, { services }), /outside the vault/);
  assert.throws(() => tool('vault_read').run({ file: 'C:/Windows/win.ini' }, { services }), /outside the vault/);
  assert.throws(() => vault.write('daily', 'x', 'y'), /Folder must be/);
  assert.equal(existsSync(join(dir, '..', 'win.ini')), false);
});

test('harvest turns a project into a wiki article that links back', async () => {
  const { dir, vault } = fresh();
  mkdirSync(join(dir, 'projects', 'budget-app'), { recursive: true });
  writeFileSync(join(dir, 'projects', 'budget-app', 'notes.md'), 'Built a budget sheet in Excel with Python. Lesson: ask for income first.');
  let prompt = '';
  const services = { vault, complete: async (p) => { prompt = p; return '## What it is\nA budget app.'; } };
  const r = await tool('vault_harvest').run({ project: 'projects/budget-app' }, { services });
  assert.equal(r.file, 'wiki/budget-app.md');
  assert.match(prompt, /ask for income first/);
  assert.match(readFileSync(join(dir, r.file), 'utf8'), /\[\[projects\/budget-app\]\]/);
});

test('SKILL.md files: written for every skill, and an edited file updates Maya', () => {
  const { dir } = fresh();
  const store = createStore(':memory:');
  const skills = join(dir, 'skills');
  const first = syncSkillFiles(store, skills, slug);
  assert.ok(first.written >= 5);
  const plan = readFileSync(join(skills, 'plan-today', 'SKILL.md'), 'utf8');
  assert.deepEqual(parseSkillMarkdown(plan).name, 'Plan Today');
  assert.equal(syncSkillFiles(store, skills, slug).written, 0); // nothing changed: nothing rewritten

  // The user edits the file in Obsidian: Maya takes the new steps.
  writeFileSync(join(skills, 'plan-today', 'SKILL.md'), plan.replace(/Then say the top 3 in one sentence\./, 'Then read the top 3 slowly.'));
  assert.equal(syncSkillFiles(store, skills, slug).updated, 1);
  assert.match(store.get("SELECT steps FROM skills WHERE name = 'Plan Today'").steps, /read the top 3 slowly/);

  // A new skill written by hand (or by Claude Code), in any folder name, joins Maya once.
  mkdirSync(join(skills, 'mine'));
  writeFileSync(join(skills, 'mine', 'SKILL.md'), skillToMarkdown({ name: 'Goodnight routine', when: 'goodnight, going to sleep', steps: '1. Turn on dark mode.', tools: '^pc_dark_mode$' }));
  syncSkillFiles(store, skills, slug);
  assert.ok(store.get("SELECT id FROM skills WHERE name = 'Goodnight routine'"));
  assert.equal(existsSync(join(skills, 'goodnight-routine')), false);
  assert.equal(matchSkill(store, 'goodnight').name, 'Goodnight routine');

  // Broken or secret-holding files are skipped, never half-loaded.
  mkdirSync(join(skills, 'bad'));
  writeFileSync(join(skills, 'bad', 'SKILL.md'), 'no front matter');
  assert.deepEqual(syncSkillFiles(store, skills, slug).skipped, ['bad']);
});

test('the starter buttons are found by their names, and older skills keep their requests', () => {
  const store = createStore(':memory:');
  for (const [said, name] of [['plan today', 'Plan Today'], ['inbox brief', 'Inbox Brief'], ['give me the intel brief', 'Intel Brief'],
    ['deep research on solar panels', 'Deep Research'], ['weekly review', 'Weekly Review'],
    ['plan my day', 'Plan my day by energy'], ['clean my inbox', 'Inbox clean-up']]) assert.equal(matchSkill(store, said)?.name, name, said);
});
