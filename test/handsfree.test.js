import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, parseDictation } from '../src/renderer/shared/voicecommands.js';
import { createVoiceControl } from '../src/main/services/voicecontrol.js';

/** A fake PC that records what Maya typed, pressed and chorded, always in the user's app (chrome). */
function fakePc() {
  const did = [];
  const pc = {
    foreground: async () => ({ hwnd: 5, process: 'chrome' }), activate: async () => {}, elements: async () => [],
    type: async (t) => did.push(`type:${t}`), keys: async (k) => did.push(`keys:${k}`), chord: async (...k) => did.push(`chord:${k.map((x) => x.toString(16)).join('+')}`),
  };
  return { did, vc: createVoiceControl({ pc, overlay() {}, computer: { lastExternal: () => null }, bounds: () => ({}) }) };
}

test('window commands by voice (reel: "slide it to the left", "close the window")', async () => {
  assert.deepEqual(parseCommand('Slide it to the left.'), { cmd: 'window', action: 'left' });
  assert.deepEqual(parseCommand('move this window to the right side'), { cmd: 'window', action: 'right' });
  assert.deepEqual(parseCommand('Maximize'), { cmd: 'window', action: 'max' });
  assert.deepEqual(parseCommand('move it to the other screen'), { cmd: 'window', action: 'screen' });
  assert.deepEqual(parseCommand('Close the window'), { cmd: 'window', action: 'close' });
  assert.equal(parseCommand('close the deal with Rahul tomorrow'), null); // a sentence for Maya, not a command
  const { did, vc } = fakePc();
  assert.equal((await vc.run({ cmd: 'window', action: 'left' })).said, 'Moved to the left');
  await vc.run({ cmd: 'window', action: 'close' });
  assert.deepEqual(did, ['chord:5b+25', 'chord:12+73']); // Win+Left, Alt+F4
});

test('hands-free typing to coding agents: talk, then "send it"', async () => {
  assert.deepEqual(parseCommand('start dictation'), { cmd: 'dictation', on: true });
  assert.deepEqual(parseDictation('Fix the login bug in auth dot js, send it.'), { action: 'type', text: 'Fix the login bug in auth dot js', send: true });
  assert.deepEqual(parseDictation('send it'), { action: 'send' });
  assert.deepEqual(parseDictation('Scratch that.'), { action: 'scratch' });
  assert.deepEqual(parseDictation('new line'), { action: 'newline' });
  assert.deepEqual(parseDictation('Stop dictation.'), { action: 'stop' });
  assert.deepEqual(parseDictation('Please send it to Rahul by Friday'), { action: 'type', text: 'Please send it to Rahul by Friday' });

  const { did, vc } = fakePc();
  await vc.run({ cmd: 'dictate', text: 'um open the auth file comma' });
  await vc.run({ cmd: 'dictate', text: 'and fix the bug', send: true });
  await vc.run({ cmd: 'dictate', text: 'thanks' });
  assert.deepEqual(did, ['type:Open the auth file,', 'type: and fix the bug', 'keys:{ENTER}', 'type:Thanks']);
});
