import { test } from 'node:test';
import assert from 'node:assert/strict';
import { socialTools, socialSite, signedOut } from '../src/main/tools/social.js';
import { selectTools } from '../src/main/tools/select.js';
import { allTools } from '../src/main/tools/index.js';
import { CLOUD_PRIVATE } from '../src/main/brain.js';
import { MCP_PRESETS } from '../src/main/services/mcp-presets.js';

const tool = (n) => socialTools.find((t) => t.name === n);
/** A fake Maya browser: Instagram and X signed in, Facebook shows its login page. */
function fakeBrowser() {
  const opened = [];
  return { opened, open: async (url) => {
    opened.push(url);
    if (url.includes('facebook')) return { url: 'https://www.facebook.com/login/', text: 'Log in to Facebook', elements: '1 field: Email\n2 field (password): Password' };
    return { url, text: `New on ${new URL(url).host}: Priya liked your photo`, elements: '1 link: Home' };
  } };
}

test('spoken site names map to the right site', () => {
  assert.equal(socialSite('Insta'), 'instagram');
  assert.equal(socialSite('twitter'), 'x');
  assert.equal(socialSite('LinkedIn'), 'linkedin');
  assert.equal(socialSite('facebook.com'), 'facebook');
  assert.equal(socialSite('myspace'), null);
  assert.ok(signedOut({ url: 'https://x.com/i/jf/onboarding/web?redirect_after_login=%2Fnotifications' }) && signedOut({ url: 'https://x.com/i/flow/login' }) && !signedOut({ url: 'https://x.com/home', elements: '1 link: Home' }));
});

test('open a page, and a sign-in page is reported instead of read', async () => {
  const browser = fakeBrowser();
  const r = await tool('social_open').run({ site: 'insta', page: 'messages' }, { services: { browser } });
  assert.equal(browser.opened[0], 'https://www.instagram.com/direct/inbox/');
  assert.equal(r.signedIn, true);
  const fb = await tool('social_open').run({ site: 'facebook' }, { services: { browser } });
  assert.equal(fb.signedIn, false);
  assert.match(fb.message, /sign in to Facebook themselves/);
  assert.match((await tool('social_open').run({ site: 'orkut' }, { services: { browser } })).error, /I do not know/);
});

test('check all: each site\'s notifications, signed-out ones flagged', async () => {
  const browser = fakeBrowser();
  const r = await tool('social_check').run({}, { services: { browser } });
  assert.deepEqual(r.sites.map((s) => `${s.site}:${s.signedIn}`), ['Instagram:true', 'Facebook:false', 'X (Twitter):true', 'LinkedIn:true']);
  assert.match(r.sites[0].text, /Priya liked your photo/);
  assert.ok(browser.opened.every((u) => /notifications/.test(u)));
});

test('social requests reach the social tools; social feeds never go to cloud models', () => {
  const names = (q) => selectTools(allTools, q).map((t) => t.name);
  assert.ok(names('check my instagram notifications').includes('social_open'));
  assert.ok(names('anything new on my social media?').includes('social_check'));
  assert.ok(names('post this on linkedin').includes('browser_click'));
  assert.ok(!names('add a task to buy milk').includes('social_check'));
  assert.ok(CLOUD_PRIVATE.test('social_check') && CLOUD_PRIVATE.test('social_open'));
});

test('Windows-MCP is offered, off until the user turns it on, and asks before changing anything', () => {
  const w = MCP_PRESETS.windows;
  assert.deepEqual(w.args, ['/c', 'uvx', 'windows-mcp@0.9.0']);
  assert.equal(w.permission, 'ask');
  assert.ok(!w.enabled);
});
