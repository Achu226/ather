// Talk to Maya from any terminal, like Mercury's `mercury` command: `maya "add a task to call the bank tomorrow"`.
// A tiny HTTP endpoint on 127.0.0.1 only, guarded by a random token kept in Maya's data folder; `maya.cmd` (on the
// user's PATH) reads the token and asks. Answers come from the same brain as the Telegram channel: anything that needs
// an approval card is refused here, to be approved on the PC.
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const CLI_PORT = 47321;

/** The command the user types: a Windows batch file that asks the running Maya (PowerShell, no Node needed). Exported for tests. */
export function cliScript(tokenFile, port = CLI_PORT) {
  return [
    '@echo off',
    'rem Maya from the terminal: maya "what is on today?"',
    'if "%~1"=="" (echo Usage: maya "your question or task"& echo Maya must be running on this PC.& exit /b 1)',
    // The words go through an environment variable, so quotes and symbols in them never become PowerShell code.
    'set "MAYA_ASK=%*"',
    `powershell -NoProfile -NonInteractive -Command "$t = Get-Content -Raw '${tokenFile}'; $b = @{ text = $env:MAYA_ASK.Trim().Trim([char]34) } | ConvertTo-Json -Compress; ` +
      `try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:${port}/ask' -Method Post -ContentType 'application/json; charset=utf-8' -Headers @{ Authorization = 'Bearer ' + $t.Trim() } -Body ([Text.Encoding]::UTF8.GetBytes($b)) -TimeoutSec 600; Write-Output $r.answer } ` +
      'catch { Write-Output (\'Maya is not answering: \' + $_.Exception.Message + \' (is Maya running?)\'); exit 1 }"',
  ].join('\r\n') + '\r\n';
}

/** answer(text) → reply text; isLocked() → true while Maya's PIN lock is on. */
export function createCli({ answer, isLocked = () => false, tokenFile, port = CLI_PORT }) {
  mkdirSync(dirname(tokenFile), { recursive: true });
  if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(24).toString('hex'), { mode: 0o600 });
  const token = Buffer.from(readFileSync(tokenFile, 'utf8').trim());
  const authorized = (req) => {
    const got = Buffer.from(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
    return got.length === token.length && timingSafeEqual(got, token);
  };
  let busy = Promise.resolve();
  const server = createServer((req, res) => {
    const reply = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
    // Web pages cannot use this: no CORS, and a browser cannot know the token.
    if (req.method !== 'POST' || req.url !== '/ask') return reply(404, { error: 'POST /ask' });
    if (!authorized(req)) return reply(401, { error: 'Wrong or missing token.' });
    if (isLocked()) return reply(423, { error: 'Maya is locked with a PIN. Unlock it on the PC.' });
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { raw += d; if (raw.length > 20_000) req.destroy(); });
    req.on('end', () => {
      let text = '';
      try { text = String(JSON.parse(raw || '{}').text || '').trim(); } catch { /* not JSON */ }
      if (!text) return reply(400, { error: 'Send {"text": "..."}' });
      // One question at a time, in order, like typing to Maya.
      busy = busy.then(() => answer(text)).then((a) => reply(200, { answer: a }), (e) => reply(500, { error: e.message }));
    });
  });
  return {
    start: () => new Promise((resolve) => { server.once('error', () => resolve(false)); server.listen(port, '127.0.0.1', () => resolve(true)); }),
    stop: () => server.close(),
    /** Puts maya.cmd in a folder on the user's PATH (WindowsApps is on it by default). */
    installCommand(dir) {
      const file = join(dir, 'maya.cmd');
      writeFileSync(file, cliScript(tokenFile, port));
      return file;
    },
  };
}
