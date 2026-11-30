import { useEffect, useState } from 'react';
import { useSetting } from './Settings.jsx';

const errText = (e) => e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

function Card({ icon, name, on, detail, children, say }) {
  return (
    <section className="panel conn" aria-label={name}>
      <div className="row"><h2 style={{ margin: 0 }}>{icon} {name}</h2><span className="spacer" />{on !== null && <span className={`badge ${on ? '' : 'late'}`}>{on ? '✓ Connected' : 'Not connected'}</span>}</div>
      <p className="muted">{detail}</p>
      {children}
      {say && <p className="muted"><small>Say: “{say}”</small></p>}
    </section>
  );
}

/** Everything Maya can connect to, with its status: one place, each with a big button (or say it to Maya). */
export default function Connections({ go, version }) {
  const [feeds, setFeeds] = useSetting('calendarFeeds', []);
  const [feedName, setFeedName] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [mail, setMail] = useState(null);
  const [sos, setSos] = useState({});
  const [chrome, setChrome] = useState([]);
  const [providers, setProviders] = useState([]);
  const [msg, setMsg] = useState(null);
  const [tg, setTg] = useState(null);
  const [watches, setWatches] = useState([]);
  const [watchUrl, setWatchUrl] = useState('');
  const [watchWhat, setWatchWhat] = useState('');
  const loadWatches = () => window.ather.tool('watch_list', {}).then(setWatches).catch(() => {});
  useEffect(() => { loadWatches(); }, [version]);
  const addWatch = async (e) => {
    e.preventDefault();
    try { await window.ather.tool('watch_add', { url: watchUrl, what: watchWhat || watchUrl }); setWatchUrl(''); setWatchWhat(''); setMsg('✓ Watching it: the first check is within 10 minutes.'); loadWatches(); }
    catch (err) { setMsg(`⚠ ${errText(err)}`); }
  };
  const [token, setToken] = useState('');
  useEffect(() => { window.ather.telegramStatus?.().then(setTg).catch(() => {}); }, [version]);
  const connectTelegram = async (e) => {
    e.preventDefault();
    setMsg('Checking the token with Telegram…');
    try { setTg(await window.ather.telegramSetToken(token)); setToken(''); setMsg(null); } catch (err) { setMsg(`⚠ ${errText(err)}`); }
  };
  useEffect(() => {
    window.ather.getSetting('mail', null).then(setMail);
    window.ather.getSetting('sos', {}).then((s) => setSos(s || {}));
    window.ather.chromeProfiles().then(setChrome).catch(() => {});
    window.ather.providers?.().then(setProviders).catch(() => {});
  }, [version]);
  const open = async (name) => { setMsg(`Opening ${name}…`); try { await window.ather.tool('pc_open_app', { name }); setMsg(`✓ Opened ${name} in your browser.`); } catch (e) { setMsg(`⚠ ${errText(e)}`); } };
  const cloud = providers.filter((p) => !p.local && p.hasKey);

  return (
    <>
      <h1 className="page-title">Connections</h1>
      <p className="page-sub">What Maya can use for you. Everything stays on this PC; you can ask Maya instead of clicking.</p>
      {msg && <p className="muted" role="status">{msg}</p>}
      <div className="grid a11y-grid">
        <Card icon="✉️" name="Email (Gmail, Outlook, Yahoo)" on={!!mail} detail={mail ? `Signed in as ${mail.user}. Maya reads, sorts and replies (you approve each send).` : 'Connect once with an app password; Maya never sees your normal password.'} say="any emails I need to reply to?">
          <button className="btn primary" onClick={() => go('inbox')}>{mail ? 'Open Inbox' : 'Connect email'}</button>
        </Card>

        <Card icon="📅" name="Google / Outlook / Apple Calendar" on={feeds.length > 0} detail="Paste the calendar's private iCal (.ics) link. Google: Calendar settings → your calendar → “Secret address in iCal format”. Outlook: Settings → Calendar → Shared calendars → Publish → ICS. iCloud: share calendar → Public calendar." say="what's on my calendar this week?">
          <ul className="list">{feeds.map((f, i) => (
            <li className="item" key={i}><span className="item-title">📅 <b>{f.name}</b> <small className="muted">{f.url.slice(0, 48)}…</small></span>
              <button className="btn small" onClick={() => setFeeds(feeds.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>Remove</button></li>
          ))}</ul>
          <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (/^https?:\/\/|^webcal:\/\//i.test(feedUrl)) { setFeeds([...feeds, { name: feedName || 'Calendar', url: feedUrl.replace(/^webcal:/i, 'https:') }]); setFeedName(''); setFeedUrl(''); } else setMsg('⚠ Paste the full link starting with https:// or webcal://'); }}>
            <input className="input" style={{ width: 150 }} placeholder="Name (e.g. Google)" value={feedName} onChange={(e) => setFeedName(e.target.value)} aria-label="Calendar name" />
            <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="https://…/basic.ics" value={feedUrl} onChange={(e) => setFeedUrl(e.target.value)} aria-label="Calendar link" />
            <button className="btn primary">Add calendar</button>
          </form>
        </Card>

        <Card icon="💬" name="WhatsApp" on detail="WhatsApp Web in your Chrome. Maya opens chats, writes messages for you to send, and saves videos and photos to your Desktop." say="open my WhatsApp chat with Amma / save the video from my WhatsApp to the desktop">
          <button className="btn" onClick={() => open('WhatsApp')}>Open WhatsApp</button>
        </Card>

        <Card icon="📞" name="Phone (Windows Phone Link)" on={!!sos.phones?.length} detail={sos.phones?.length ? `Emergency number ${sos.phones[0]}. Calls go through your paired phone.` : 'Pair your phone once in the Phone Link app, then save an emergency number.'} say="call Amma">
          <div className="row wrap"><button className="btn" onClick={() => open('Phone Link')}>Open Phone Link</button><button className="btn" onClick={() => go('accessibility')}>Emergency numbers</button></div>
        </Card>

        <Card icon="🌐" name="Chrome and your accounts" on={chrome.length > 0} detail={chrome.length ? `Maya opens Gmail, YouTube, Drive, ChatGPT and more signed in, in your Chrome profile (${chrome.length} found).` : 'Google Chrome was not found.'} say="open YouTube / open my Google Drive">
          <div className="row wrap">{['YouTube', 'Gmail', 'Google Drive', 'Google Calendar', 'ChatGPT', 'Gemini'].map((s) => <button key={s} className="btn small" onClick={() => open(s)}>{s}</button>)}</div>
          <button className="btn small" onClick={() => go('agent')}>Choose Chrome profile</button>
        </Card>

        <Card icon="🧠" name="Cloud AI (OpenAI, Gemini, Claude…)" on={cloud.length > 0} detail={cloud.length ? `Using: ${cloud.map((p) => p.name).join(', ')}. Also gives Maya the ChatGPT voices.` : 'Optional. Maya works fully offline; add a key for bigger models or the ChatGPT voices.'}>
          <button className="btn" onClick={() => go('models')}>AI models</button>
        </Card>

        <Card icon="✈️" name="Telegram (Maya on your phone)" on={!!tg?.paired}
          detail={tg?.paired ? `Paired with ${tg.chat} through @${tg.bot}. Message the bot from anywhere: questions, tasks, reminders, notes. Mouse, keyboard and sending mail still need your OK on the PC.`
            : 'Talk to Maya from your phone, free, through your own Telegram bot. Only your chat is answered.'}>
          {!tg?.configured && (
            <form className="field" onSubmit={connectTelegram}>
              <ol className="muted steps"><li>On your phone, open Telegram and message <b>@BotFather</b>.</li><li>Send <code>/newbot</code>, pick a name, and copy the token it gives you.</li><li>Paste it here.</li></ol>
              <div className="row wrap">
                <input className="input" style={{ flex: 1, minWidth: 220 }} type="password" autoComplete="off" placeholder="123456:ABC…" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Telegram bot token" />
                <button className="btn primary" disabled={!token.trim()}>Connect</button>
              </div>
            </form>
          )}
          {tg?.configured && !tg.paired && (
            <p>Now open <b>@{tg.bot}</b> in Telegram on your phone and send this code:<br /><span className="pair-code" aria-label={`Pairing code ${tg.code.split('').join(' ')}`}>{tg.code}</span></p>
          )}
          {tg?.configured && (
            <div className="field"><label htmlFor="tg-voice">🎙️ Send Maya voice notes; she hears them on this PC. Answer by voice:</label>
              <select id="tg-voice" className="input" value={tg.voiceReplies || 'voice-notes'} onChange={async (e) => setTg(await window.ather.telegramVoiceReplies(e.target.value))}>
                <option value="voice-notes">After my voice notes</option><option value="always">Always</option><option value="never">Never (text only)</option>
              </select></div>
          )}
          {tg?.configured && (
            <div className="field">
              <b>👥 Caregivers</b> <span className="muted">get SOS alerts (with your Medical ID), missed medicines and the daily update. They cannot use Maya or see your data.</span>
              {!!tg.caregivers?.length && <ul className="list">{tg.caregivers.map((c) => (
                <li className="item" key={c.id}><span className="item-title">{c.name}</span>
                  <button className="btn small" onClick={async () => setTg(await window.ather.telegramRemoveCaregiver(c.id))} aria-label={`Remove caregiver ${c.name}`}>Remove</button></li>
              ))}</ul>}
              <p className="muted">To add one, they message <b>@{tg.bot}</b> this one-time code: <span className="pair-code small-code" aria-label={`Caregiver code ${tg.caregiverCode.split('').join(' ')}`}>{tg.caregiverCode}</span></p>
            </div>
          )}
          {tg?.error && <p className="muted" role="status">⚠ {tg.error}</p>}
          {tg?.configured && <button className="btn small" onClick={async () => setTg(await window.ather.telegramForget())}>Disconnect Telegram</button>}
        </Card>

        <Card icon="🌐" name="Maya browser" on
          detail="Maya's own browser: sign in to your sites once (Gmail, college portal, shops), then Maya reads, clicks and types there for you. She never types passwords, and asks before sending, buying, posting or deleting."
          say="open my college portal and check my attendance">
          <button className="btn small primary" onClick={() => window.ather.browserShow()}>Open Maya browser to sign in</button>
        </Card>

        <Card icon="💬" name="Social media" on={null}
          detail="Sign in once to each site in Maya's browser (you type the password yourself). Then Maya reads your notifications and messages, replies and posts by voice, and always asks before posting or sending."
          say="anything new on my social media?">
          <div className="row wrap">
            {[['Instagram', 'https://www.instagram.com/'], ['Facebook', 'https://www.facebook.com/'], ['X (Twitter)', 'https://x.com/login'], ['LinkedIn', 'https://www.linkedin.com/login'], ['YouTube', 'https://www.youtube.com/'], ['Reddit', 'https://www.reddit.com/login/'], ['WhatsApp Web', 'https://web.whatsapp.com/']].map(([site, url]) => (
              <button key={site} className="btn small" onClick={() => window.ather.browserShow(url)} aria-label={`Sign in to ${site} in Maya's browser`}>{site}</button>
            ))}
          </div>
        </Card>

        <Card icon="🔔" name="Watch a website" on={watches.length > 0}
          detail="Maya re-reads a page every few hours and tells you when it changes (also on Telegram): exam results, a notice, a price." say="tell me when https://… changes">
          {!!watches.length && <ul className="list">{watches.map((w) => (
            <li className="item" key={w.id}><span className="item-title"><b>{w.what}</b> <small className="muted">{w.error ? `⚠ ${w.error}` : w.checked ? `checked ${new Date(w.checked).toLocaleString([], { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}` : 'first check soon'} · every {w.every_hours} h</small></span>
              <button className="btn small" onClick={() => window.ather.tool('watch_remove', { which: w.id }).then(loadWatches)} aria-label={`Stop watching ${w.what}`}>Stop</button></li>
          ))}</ul>}
          <form className="row wrap" onSubmit={addWatch}>
            <input className="input" style={{ width: 150 }} placeholder="Name (e.g. Results)" value={watchWhat} onChange={(e) => setWatchWhat(e.target.value)} aria-label="Watch name" />
            <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="https://…" value={watchUrl} onChange={(e) => setWatchUrl(e.target.value)} aria-label="Page to watch" />
            <button className="btn primary" disabled={!watchUrl.trim()}>Watch</button>
          </form>
        </Card>

        <Card icon="🔌" name="More tools (MCP)" on detail="GitHub, files, browser automation, docs and more, as connected tools Maya can use." >
          <button className="btn" onClick={() => go('mcp')}>Connected tools</button>
        </Card>
      </div>
    </>
  );
}
