// Maya uses the apps on your Android phone (like the Mika / phone-agent repos): it reads the screen as numbered buttons
// from Android's own UI dump, then taps, types, scrolls and opens apps over adb. Free; nothing leaves your PC and phone.
// Needs "USB debugging" (or Wireless debugging) switched on once in the phone's Developer options.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RISKY } from './browser.js';

// Taps that spend money, send, post or delete wait for the user's OK (the same rule as Maya's browser).
export const phoneRisky = (label) => RISKY.test(label || '') || /\b(pay|₹|rs\.?\s?\d|upi|place order|confirm order)\b/i.test(label || '');

// Common apps by spoken name; anything else is matched against the installed package names.
const APPS = { whatsapp: 'com.whatsapp', youtube: 'com.google.android.youtube', chrome: 'com.android.chrome', gmail: 'com.google.android.gm',
  maps: 'com.google.android.apps.maps', 'google maps': 'com.google.android.apps.maps', instagram: 'com.instagram.android', telegram: 'org.telegram.messenger',
  spotify: 'com.spotify.music', camera: 'com.android.camera', settings: 'com.android.settings', photos: 'com.google.android.apps.photos',
  'play store': 'com.android.vending', phone: 'com.google.android.dialer', messages: 'com.google.android.apps.messaging', calendar: 'com.google.android.calendar',
  gpay: 'com.google.android.apps.nbu.paisa.user', 'google pay': 'com.google.android.apps.nbu.paisa.user', phonepe: 'com.phonepe.app', paytm: 'net.one97.paytm',
  swiggy: 'in.swiggy.android', zomato: 'com.application.zomato', amazon: 'in.amazon.mShop.android.shopping', flipkart: 'com.flipkart.android' };

/** Where adb is: on the PATH, the Android SDK, or the WinGet Platform-Tools package. */
export function findAdb(env = process.env) {
  const tries = [join(env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'), join(env.ANDROID_HOME || env.ANDROID_SDK_ROOT || '', 'platform-tools', 'adb.exe'),
    join(env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages', 'Google.PlatformTools_Microsoft.Winget.Source_8wekyb3d8bbwe', 'platform-tools', 'adb.exe')];
  return tries.find((p) => p && existsSync(p)) || 'adb';
}

/** Android's UI dump (uiautomator XML) → numbered things a person can see and tap. Exported for tests. */
export function parseScreen(xml) {
  const items = [];
  for (const m of String(xml).matchAll(/<node\b([^>]*?)\/?>/g)) {
    const a = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#10;/g, ' ')]));
    const label = (a.text || a['content-desc'] || '').trim();
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(a.bounds || '');
    if (!b || a.visible === 'false') continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    const tappable = a.clickable === 'true' || a['long-clickable'] === 'true';
    const field = /EditText/.test(a.class || '');
    if (!label && !tappable && !field) continue;
    if (x2 - x1 < 4 || y2 - y1 < 4) continue;
    items.push({ i: items.length + 1, label: label || (field ? 'text box' : (a['resource-id'] || '').split('/').pop().replace(/_/g, ' ')), x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2), kind: field ? 'text box' : tappable ? 'button' : 'text' });
  }
  return items;
}

/** Text for `adb shell input text`: spaces become %s and shell characters are escaped. Exported for tests. */
export const adbText = (s) => String(s).replace(/[\\'"`$&|;<>()*?~#!]/g, (c) => `\\${c}`).replace(/ /g, '%s');

/** run(args) → stdout string; tests pass a fake adb. */
export function createPhone({ run = null } = {}) {
  const adb = findAdb();
  const exec = run || ((args, opts = {}) => new Promise((resolve, reject) => execFile(adb, args, { windowsHide: true, timeout: 20_000, maxBuffer: 16 * 1024 * 1024, encoding: opts.binary ? 'buffer' : 'utf8' },
    (e, out, err) => (e ? reject(new Error(String(err || e.message).trim() || 'adb failed')) : resolve(out)))));
  let screen = []; // the numbered items from the last look

  async function device() {
    const out = await exec(['devices', '-l']).catch((e) => { throw new Error(/ENOENT|not recognized/.test(e.message) ? 'adb is not installed. Install Android Platform-Tools, then connect your phone.' : e.message); });
    const lines = String(out).split('\n').slice(1).map((l) => l.trim()).filter(Boolean);
    const ready = lines.find((l) => /\sdevice\b/.test(l));
    if (!ready) {
      if (lines.some((l) => /unauthorized/.test(l))) throw new Error('Your phone is asking "Allow USB debugging?": tap Allow on the phone, then try again.');
      throw new Error('No phone is connected. Connect it with a USB cable and switch on USB debugging (Settings → Developer options), or pair it with Wireless debugging.');
    }
    return { serial: ready.split(/\s+/)[0], model: (/model:(\S+)/.exec(ready) || [])[1]?.replace(/_/g, ' ') || 'phone' };
  }
  const shell = (...a) => exec(['shell', ...a]);

  return {
    device,
    /** What is on the phone now: numbered buttons, text boxes and texts (and a screenshot for the AI to look at). */
    async look({ picture = true } = {}) {
      const d = await device();
      await shell('uiautomator', 'dump', '/sdcard/maya-ui.xml');
      screen = parseScreen(await shell('cat', '/sdcard/maya-ui.xml'));
      const png = picture ? await exec(['exec-out', 'screencap', '-p'], { binary: true }).catch(() => null) : null;
      return { phone: d.model, items: screen, picture: png?.length ? `data:image/png;base64,${Buffer.from(png).toString('base64')}` : null };
    },
    item: (n) => screen.find((s) => s.i === n) || null,
    async tap({ n, x, y }) {
      await device();
      const it = n ? screen.find((s) => s.i === n) : null;
      if (n && !it) throw new Error(`There is no number ${n} on the phone screen: look again first.`);
      await shell('input', 'tap', String(it ? it.x : Math.round(x)), String(it ? it.y : Math.round(y)));
      return { tapped: it ? it.label : `${x},${y}` };
    },
    async type(text, { enter = false } = {}) {
      await device();
      if (/[^\x20-\x7e]/.test(text)) throw new Error('The phone keyboard over adb types English letters only; say it in English, or use the phone keyboard.');
      await shell('input', 'text', adbText(text));
      if (enter) await shell('input', 'keyevent', '66');
      return { typed: text };
    },
    async key(name) {
      await device();
      const code = { back: 4, home: 3, enter: 66, recent: 187, apps: 187, delete: 67, 'volume up': 24, 'volume down': 25, power: 26 }[name];
      if (!code) throw new Error('Keys: back, home, enter, recent apps, delete, volume up, volume down.');
      await shell('input', 'keyevent', String(code));
      return { pressed: name };
    },
    async scroll(direction = 'down') {
      await device();
      const size = /(\d+)x(\d+)/.exec(await shell('wm', 'size')) || [0, 1080, 2400];
      const [w, h] = [Number(size[1]), Number(size[2])];
      const [from, to] = direction === 'up' ? [0.3, 0.75] : [0.75, 0.3];
      await shell('input', 'swipe', String(w / 2 | 0), String(h * from | 0), String(w / 2 | 0), String(h * to | 0), '350');
      return { scrolled: direction };
    },
    async open(app) {
      await device();
      const name = String(app).toLowerCase().trim();
      let pkg = APPS[name];
      if (!pkg) {
        const list = String(await shell('pm', 'list', 'packages')).split('\n').map((l) => l.replace('package:', '').trim()).filter(Boolean);
        const word = name.replace(/[^a-z0-9]/g, '');
        pkg = list.find((p) => p.split('.').some((part) => part === word)) || list.find((p) => p.replace(/\./g, '').includes(word));
      }
      if (!pkg) return { error: `"${app}" is not installed on the phone.` };
      await shell('monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1');
      return { opened: app, package: pkg };
    },
  };
}
