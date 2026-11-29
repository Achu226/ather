import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhone, parseScreen, adbText, phoneRisky } from '../src/main/services/phone.js';
import { phoneTools } from '../src/main/tools/phone.js';
import { selectTools } from '../src/main/tools/select.js';
import { allTools } from '../src/main/tools/index.js';

// A real-shaped uiautomator dump (Swiggy-like checkout screen).
const XML = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
<node index="0" text="" resource-id="" class="android.widget.FrameLayout" clickable="false" bounds="[0,0][1080,2400]">
<node index="0" text="Search for dishes" resource-id="in.swiggy.android:id/search" class="android.widget.EditText" clickable="true" bounds="[40,120][1040,220]" />
<node index="1" text="Masala Dosa" class="android.widget.TextView" clickable="false" bounds="[40,300][700,360]" />
<node index="2" text="" content-desc="Add to cart" class="android.widget.Button" clickable="true" bounds="[760,300][1040,380]" />
<node index="3" text="Place Order &amp; Pay ₹180" class="android.widget.Button" clickable="true" bounds="[40,2200][1040,2320]" />
<node index="4" text="" class="android.view.View" clickable="false" bounds="[0,0][0,0]" />
</node></hierarchy>`;

/** A fake adb: one phone connected, records every shell command. */
function fakeAdb({ devices = 'List of devices attached\nR58N123 device product:a52 model:Galaxy_A52 device:a52\n' } = {}) {
  const sent = [];
  const run = async (args) => {
    sent.push(args.join(' '));
    if (args[0] === 'devices') return devices;
    if (args.join(' ').includes('cat /sdcard/maya-ui.xml')) return XML;
    if (args[0] === 'exec-out') return Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    if (args.join(' ') === 'shell wm size') return 'Physical size: 1080x2400';
    if (args.join(' ') === 'shell pm list packages') return 'package:com.whatsapp\npackage:in.swiggy.android\npackage:com.example.notesapp\n';
    return '';
  };
  return { sent, phone: createPhone({ run }) };
}

test('the phone screen becomes numbered things to tap', () => {
  const items = parseScreen(XML);
  assert.deepEqual(items.map((i) => `${i.i} ${i.kind}: ${i.label} @${i.x},${i.y}`), [
    '1 text box: Search for dishes @540,170', '2 text: Masala Dosa @370,330', '3 button: Add to cart @900,340', '4 button: Place Order & Pay ₹180 @540,2260']);
});

test('look, open, tap, type, scroll and keys go to adb', async () => {
  const { sent, phone } = fakeAdb();
  const seen = await phone.look();
  assert.equal(seen.phone, 'Galaxy A52');
  assert.match(seen.picture, /^data:image\/png;base64,/);
  await phone.tap({ n: 1 });
  await phone.type("dosa & vada", { enter: true });
  await phone.scroll('down');
  await phone.key('back');
  assert.deepEqual((await phone.open('Notes App')).package, 'com.example.notesapp');
  assert.deepEqual((await phone.open('whatsapp')).package, 'com.whatsapp');
  assert.ok(sent.includes('shell input tap 540 170'));
  assert.ok(sent.includes('shell input text dosa%s\\&%svada'));
  assert.ok(sent.includes('shell input keyevent 66'));
  assert.ok(sent.includes('shell input swipe 540 1800 540 720 350'));
  assert.ok(sent.includes('shell monkey -p com.whatsapp -c android.intent.category.LAUNCHER 1'));
  await assert.rejects(phone.type('வணக்கம்'), /English letters/);
});

test('paying on the phone waits for the user; a plain tap does not', async () => {
  const { sent, phone } = fakeAdb();
  await phone.look();
  const asked = [];
  const tap = phoneTools.find((t) => t.name === 'phone_tap');
  const ctx = (yes) => ({ services: { phone, confirm: async (r) => { asked.push(r.args.tap); return yes; } } });
  assert.equal((await tap.run({ number: 4 }, ctx(false))).denied, true);
  assert.ok(!sent.includes('shell input tap 540 2260'));
  await tap.run({ number: 3 }, ctx(false)); // "Add to cart" is not a payment
  assert.ok(sent.includes('shell input tap 900 340'));
  assert.deepEqual(asked, ['Place Order & Pay ₹180']);
  assert.ok(phoneRisky('Pay ₹180') && phoneRisky('Send') && !phoneRisky('Search'));
});

test('clear help when no phone is connected or USB debugging is not allowed', async () => {
  await assert.rejects(fakeAdb({ devices: 'List of devices attached\n\n' }).phone.look(), /No phone is connected/);
  await assert.rejects(fakeAdb({ devices: 'List of devices attached\nR58 unauthorized usb:1\n' }).phone.look(), /Allow USB debugging/);
  assert.equal(adbText('a b'), 'a%sb');
});

test('"on my phone" requests reach the phone tools', () => {
  const names = (q) => selectTools(allTools, q).map((t) => t.name);
  assert.ok(names('open YouTube on my phone and play lofi').includes('phone_open'));
  assert.ok(names('what is on my phone screen').includes('phone_look'));
  assert.ok(!names('add a task to buy milk').includes('phone_tap'));
});
