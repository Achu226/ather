import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { createCli } from '../src/main/services/cli.js';

const dir = mkdtempSync(join(tmpdir(), 'maya-cli-'));
const port = 47000 + Math.floor(Math.random() * 900);

test('the terminal command asks the running Maya and prints the answer', async () => {
  const asked = [];
  let locked = false;
  const cli = createCli({ tokenFile: join(dir, 'cli-token'), port, isLocked: () => locked, answer: async (t) => { asked.push(t); return `Done: ${t}`; } });
  assert.equal(await cli.start(), true);
  try {
    const token = readFileSync(join(dir, 'cli-token'), 'utf8').trim();
    const post = (headers, body) => fetch(`http://127.0.0.1:${port}/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
    assert.equal((await post({}, '{"text":"hi"}')).status, 401); // no token
    assert.equal((await post({ Authorization: 'Bearer wrong-token-0000000000000000000000000000' }, '{"text":"hi"}')).status, 401);
    assert.equal((await post({ Authorization: `Bearer ${token}` }, '{}')).status, 400);
    assert.deepEqual(await (await post({ Authorization: `Bearer ${token}` }, '{"text":"what is on today?"}')).json(), { answer: 'Done: what is on today?' });
    locked = true;
    assert.equal((await post({ Authorization: `Bearer ${token}` }, '{"text":"hi"}')).status, 423);
    locked = false;

    // The real maya.cmd, as a user would type it (quotes, an ampersand-free sentence with symbols).
    const cmd = cli.installCommand(dir);
    const out = await new Promise((resolve, reject) => execFile('cmd.exe', ['/d', '/c', cmd, 'add a task: call the bank (10am) tomorrow, it\'s urgent!'],
      { windowsHide: true, timeout: 60_000 }, (e, so, se) => (e ? reject(new Error(se || e.message)) : resolve(so.trim()))));
    assert.equal(out, "Done: add a task: call the bank (10am) tomorrow, it's urgent!");
    assert.deepEqual(asked, ['what is on today?', "add a task: call the bank (10am) tomorrow, it's urgent!"]);
  } finally {
    cli.stop();
  }
});
