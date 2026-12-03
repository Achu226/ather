// The vault: Maya's memory as plain Markdown files the user can open in Obsidian (or any editor).
//   inbox/ everything captured · projects/ work in progress · content/ what you shipped · wiki/ what you learned
//   daily/ one note per day (Plan, Schedule, Top 3, Log) · reports/ every brief and research report · skills/ SKILL.md files
// Rules: notes are only added, never overwritten (a second note with the same name gets "-2"); the daily note's
// sections are replaced one at a time; the Log is append-only. Every path is checked to stay inside the vault.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { looksLikePassword } from './clipboard.js';

export const FOLDERS = ['inbox', 'projects', 'content', 'wiki', 'daily', 'reports', 'skills'];
export const SECTIONS = ['Plan', 'Schedule', 'Top 3', 'Log'];
const README = `# Maya Vault

Maya's memory, as plain Markdown. Open this folder in Obsidian (Open folder as vault) to see it as a graph.

- inbox/ everything captured
- projects/ work in progress
- content/ what you shipped
- wiki/ what you learned (Maya's "harvest" writes here)
- daily/ one note per day: Plan, Schedule, Top 3 and a log of every request
- reports/ briefs and research reports
- skills/ one SKILL.md per skill: edit one here and Maya uses the change when it next starts
`;

/** A file-name-safe slug: "Deep Research: AI agents!" → "deep-research-ai-agents". Exported for tests. */
export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'note';
const localDate = (d = new Date()) => d.toLocaleDateString('en-CA');
const hhmm = (d = new Date()) => d.toTimeString().slice(0, 5);
const dailyTemplate = (date) => `# ${date}\n\n${SECTIONS.map((s) => `## ${s}\n\n`).join('')}`;

/** Replace one "## Name" section's body in a Markdown note (adds the section if missing). Pure; exported for tests. */
export function setSection(md, name, body) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${name}`.toLowerCase());
  const text = String(body).trim();
  if (start < 0) return `${md.trimEnd()}\n\n## ${name}\n\n${text}\n`;
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (end < 0) end = lines.length;
  return [...lines.slice(0, start + 1), '', ...(text ? [text, ''] : []), ...lines.slice(end)].join('\n');
}

/** One section's body, or ''. Pure; exported for tests. */
export function getSection(md, name) {
  const m = String(md).match(new RegExp(`^## ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'im'));
  return m ? m[1].trim() : '';
}

/** root() → the vault folder (a setting can move it). */
export function createVault({ root }) {
  const dir = () => root();
  const ensure = () => {
    for (const f of FOLDERS) mkdirSync(join(dir(), f), { recursive: true });
    if (!existsSync(join(dir(), 'README.md'))) writeFileSync(join(dir(), 'README.md'), README);
    return dir();
  };
  /** A path inside the vault, or an error: notes, reports and harvests never reach anything else. */
  const inside = (p) => {
    const full = resolve(dir(), String(p || ''));
    const rel = relative(resolve(dir()), full);
    if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('That file is outside the vault.');
    return full;
  };
  const dailyFile = (date = localDate()) => join(ensure(), 'daily', `${date}.md`);
  const daily = (date = localDate()) => {
    const f = dailyFile(date);
    if (!existsSync(f)) writeFileSync(f, dailyTemplate(date));
    return readFileSync(f, 'utf8');
  };
  const free = (folder, name) => {
    let f = join(ensure(), folder, `${name}.md`);
    for (let n = 2; existsSync(f); n++) f = join(dir(), folder, `${name}-${n}.md`);
    return f;
  };
  const mdFiles = (folder = '') => {
    const out = [];
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.name.startsWith('.')) continue; // .obsidian and other hidden folders
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p); else if (e.name.endsWith('.md')) out.push(p);
      }
    };
    const start = inside(folder);
    if (existsSync(start)) walk(start);
    return out;
  };

  return {
    root: dir, ensure, inside, dailyFile,
    daily,
    section: (name, date) => getSection(daily(date), name),
    /** Replace Plan / Schedule / Top 3 of a day's note; other sections (and the user's own) stay. */
    setSections(parts, date = localDate()) {
      let md = daily(date);
      for (const [name, body] of Object.entries(parts)) if (body != null && SECTIONS.includes(name) && name !== 'Log') md = setSection(md, name, body);
      writeFileSync(dailyFile(date), md);
      return { file: relative(dir(), dailyFile(date)) };
    },
    /** Receipt of one request, appended to today's Log. Private requests are logged without their words. */
    logRequest({ text, tier, intent, at = new Date() }) {
      const said = String(text).replace(/\s+/g, ' ').trim();
      const secret = /\b(password|passcode|pin|otp|cvv|card number)\b/i.test(said) || said.split(' ').some(looksLikePassword);
      const words = secret ? '(private request)' : said.slice(0, 120).replace(/[[\]]/g, '');
      const line = `- ${hhmm(at)} · Tier ${tier}${intent ? ` (${intent})` : ''} · ${words}\n`;
      const f = dailyFile(localDate(at));
      daily(localDate(at));
      appendFileSync(f, line);
    },
    /** How many requests went to each tier today, from the Log. */
    tierCounts(date) {
      const counts = { 1: 0, 2: 0, 3: 0 };
      for (const m of getSection(daily(date), 'Log').matchAll(/· Tier (\d)/g)) counts[m[1]] = (counts[m[1]] || 0) + 1;
      return counts;
    },
    /** A new note (never overwrites). folder: inbox (default), projects, content, wiki or reports. */
    write(folder, title, text, { date = true } = {}) {
      if (!FOLDERS.includes(folder) || folder === 'daily' || folder === 'skills') throw new Error(`Folder must be one of: inbox, projects, content, wiki, reports.`);
      const name = `${date ? `${localDate()}-` : ''}${slug(title)}`;
      const f = free(folder, name);
      writeFileSync(f, `# ${String(title).trim()}\n\n${String(text).trim()}\n`);
      return { file: relative(dir(), f).replaceAll('\\', '/'), path: f };
    },
    read(p) {
      const f = inside(p.endsWith('.md') ? p : `${p}.md`);
      if (!existsSync(f)) throw new Error(`No note "${p}" in the vault.`);
      return readFileSync(f, 'utf8').slice(0, 20_000);
    },
    list(folder = '') {
      return mdFiles(folder).map((f) => ({ file: relative(dir(), f).replaceAll('\\', '/'), modified: statSync(f).mtime.toISOString().slice(0, 16) }))
        .sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 100);
    },
    /** Notes whose name or text contain every word of the query, newest first, with a line of context. */
    search(query, limit = 10) {
      const terms = String(query).toLowerCase().split(/\s+/).filter((w) => w.length > 1);
      const hits = [];
      for (const f of mdFiles()) {
        const text = readFileSync(f, 'utf8');
        const hay = `${f}\n${text}`.toLowerCase();
        if (!terms.length || !terms.every((t) => hay.includes(t))) continue;
        const line = text.split('\n').find((l) => terms.some((t) => l.toLowerCase().includes(t))) || '';
        hits.push({ file: relative(dir(), f).replaceAll('\\', '/'), line: line.trim().slice(0, 160), modified: statSync(f).mtimeMs });
      }
      return hits.sort((a, b) => b.modified - a.modified).slice(0, limit).map(({ modified, ...h }) => h);
    },
    /** Text of a project folder's notes and readable files (for harvest), at most `max` characters. */
    projectText(p, max = 24_000) {
      const start = inside(p);
      if (!existsSync(start)) throw new Error(`No project "${p}" in the vault.`);
      const files = statSync(start).isDirectory() ? readdirSync(start, { recursive: true }).map((f) => join(start, String(f))) : [start];
      let out = '';
      for (const f of files.filter((x) => /\.(md|txt)$/i.test(x) && statSync(x).isFile())) {
        out += `\n\n### ${relative(start, f) || relative(dir(), f)}\n${readFileSync(f, 'utf8')}`;
        if (out.length > max) break;
      }
      return out.slice(0, max);
    },
  };
}
