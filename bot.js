// Telegram bot: /start -> "O'ynash" tugmasi (Mini App). BOT_TOKEN bo'lmasa o'chiq.
// Render'da webhook ishlatiladi (bot xabari serverni uyqudan uyg'otadi).
import crypto from 'node:crypto';

export const bot = { username: '', hookPath: '', secret: '' };

const TOKEN = process.env.BOT_TOKEN || '';
const APP_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const APP_NAME = process.env.APP_NAME || ''; // BotFather /newapp qisqa nomi (ixtiyoriy)

async function api(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return r.json();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function gameUrl(room) {
  return room ? `${APP_URL}/?room=${room}` : `${APP_URL}/`;
}

export async function handleUpdate(u) {
  const msg = u.message;
  if (!msg || typeof msg.text !== 'string') return;
  const [cmd, payload] = msg.text.trim().split(/\s+/);
  if (cmd !== '/start' && cmd !== '/play' && cmd !== '/start@' + bot.username) return;
  const room = /^[A-Z]{4}$/.test(payload || '') ? payload : '';
  const text = room
    ? `🕯 Do'sting seni <b>${room}</b> xonasiga chaqiryapti.\n\nUlar ko'r... lekin hammasini eshitadi. Suvga tegma.`
    : "🕯 <b>SUKUNAT</b> — 1-4 kishilik horror o'yin.\n\nKatta hovuz. Ko'r monstrlar. Ular faqat <b>suv tovushini</b> eshitadi.\nPlatformadan platformaga sakra, 3 ta kalitni top va chiqib ket.\n\nSuvga tushib ketsang — tezda chiq. Ular shamoldek tez.";
  await api('sendMessage', {
    chat_id: msg.chat.id,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: "🎮 O'ynash", web_app: { url: gameUrl(room) } }]] },
  });
}

export async function startBot() {
  if (!TOKEN) {
    console.log("[bot] BOT_TOKEN yo'q — bot o'chirilgan (o'yin baribir ishlaydi)");
    return;
  }
  try {
    const me = await api('getMe');
    if (!me.ok) throw new Error(me.description);
    bot.username = me.result.username;
    console.log('[bot] @' + bot.username);
    await api('setMyCommands', { commands: [{ command: 'start', description: "O'yinni ochish" }] });
    if (APP_URL) {
      await api('setChatMenuButton', { menu_button: { type: 'web_app', text: "O'ynash", web_app: { url: gameUrl('') } } });
      bot.secret = crypto.randomBytes(16).toString('hex');
      bot.hookPath = '/tg-hook/' + crypto.createHash('sha256').update(TOKEN).digest('hex').slice(0, 24);
      const r = await api('setWebhook', {
        url: APP_URL + bot.hookPath,
        secret_token: bot.secret,
        allowed_updates: ['message'],
      });
      console.log('[bot] webhook:', r.ok ? 'OK' : r.description);
      return;
    }
    // Lokal ishga tushirish: long polling
    await api('deleteWebhook', {});
    console.log("[bot] PUBLIC_URL yo'q — polling rejimi (faqat test uchun)");
    let offset = 0;
    for (;;) {
      try {
        const r = await api('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
        if (!r.ok) { await sleep(5000); continue; }
        for (const u of r.result) {
          offset = u.update_id + 1;
          handleUpdate(u).catch(() => {});
        }
      } catch {
        await sleep(5000);
      }
    }
  } catch (e) {
    console.log('[bot] xato:', e.message);
  }
}

export function publicConfig() {
  return { bot: bot.username || process.env.BOT_USERNAME || '', app: APP_NAME };
}
