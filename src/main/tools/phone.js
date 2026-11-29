// Phone agent tools: Maya works the apps on the user's Android phone (adb), looking before it acts.
import { phoneRisky } from '../services/phone.js';

const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });
const obj = (properties, required = []) => ({ type: 'object', properties, required });
const list = (items) => items.map((s) => `${s.i} ${s.kind}: ${s.label}`).join('\n');

export const phoneTools = [
  {
    name: 'phone_look',
    description: 'See the user\'s Android phone screen: numbered buttons, text boxes and texts, plus a picture. Use first for any task on the phone ("on my phone…"), and again after each step to check it worked.',
    parameters: obj({}),
    run: async (_, { services }) => {
      const s = await services.phone.look();
      return { phone: s.phone, screen: list(s.items) || 'Nothing readable on screen (a game or video?): look at the picture.', ...(s.picture ? { attachImage: s.picture } : {}) };
    },
  },
  {
    name: 'phone_open',
    description: 'Open an app on the user\'s phone: "open WhatsApp on my phone", "open YouTube on the phone".',
    parameters: obj({ app: str('App name, e.g. WhatsApp, YouTube, Chrome, Maps') }, ['app']),
    run: ({ app }, { services }) => services.phone.open(app),
  },
  {
    name: 'phone_tap',
    description: 'Tap a numbered item from phone_look. Paying, ordering, sending, posting or deleting asks the user first.',
    parameters: obj({ number: int('Item number from phone_look') }, ['number']),
    run: async ({ number }, { services }) => {
      const it = services.phone.item(number);
      // Like a careful person: never spend money or send something without a yes.
      if (it && phoneRisky(it.label) && !(await services.confirm?.({ name: 'phone_tap', args: { tap: it.label, on: 'your phone' } }))) {
        return { denied: true, message: `Not tapped: "${it.label}" needs the user's OK.` };
      }
      return services.phone.tap({ n: number });
    },
  },
  {
    name: 'phone_type',
    description: 'Type text into the box that is selected on the phone (tap the box first). enter: true also presses Enter (search).',
    parameters: obj({ text: str('What to type (English letters)'), enter: { type: 'boolean' } }, ['text']),
    run: ({ text, enter }, { services }) => services.phone.type(text, { enter }),
  },
  {
    name: 'phone_key',
    description: 'Press a phone key: back, home, enter, recent, delete, volume up, volume down.',
    parameters: obj({ key: { type: 'string', enum: ['back', 'home', 'enter', 'recent', 'delete', 'volume up', 'volume down'] } }, ['key']),
    run: ({ key }, { services }) => services.phone.key(key),
  },
  {
    name: 'phone_scroll',
    description: 'Scroll the phone screen up or down.',
    parameters: obj({ direction: { type: 'string', enum: ['up', 'down'] } }, ['direction']),
    run: ({ direction }, { services }) => services.phone.scroll(direction),
  },
];
