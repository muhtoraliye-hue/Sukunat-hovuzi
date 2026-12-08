// Telegram bot: /start -> "O'ynash" tugmasi (Mini App). BOT_TOKEN bo'lmasa o'chiq.
// Render'da webhook ishlatiladi (bot xabari serverni uyqudan uyg'otadi).
import crypto from 'node:crypto';
import dns from 'node:dns';

// Ba'zi serverlarda IPv6 ishlamaydi — avval IPv4 ni sinaymiz ("fetch failed" xatosining asosiy sababi)
try { dns.setDefaultResultOrder('ipv4first'); } catch {}

const TOKEN = (process.env.BOT_TOKEN || '').trim();
const APP_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
const APP_NAME = (process.env.APP_NAME || '').trim(); // BotFather /newapp qisqa nomi (ixtiyoriy)

// Webhook manzili va maxfiy kalit tokendan hisoblanadi: har qayta ishga tushganda bir xil bo'ladi,
// shuning uchun Telegram bilan aloqa bir marta uzilsa ham bot ishlashda davom etadi.
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const bot = {
  invoiceLink: (...a) => invoiceLink(...a),
  username: (process.env.BOT_USERNAME || '').trim(),
  hookPath: TOKEN && APP_URL ? '/tg-hook/' + hash('path' + TOKEN).slice(0, 24) : '',
  secret: TOKEN ? hash('secret' + TOKEN).slice(0, 48) : '',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, body, timeoutMs = 15000) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return r.json();
}

// ---------- Statistika (server beradi) ----------
let statsSource = () => null;
export function setStatsSource(fn) { statsSource = fn; }
const SHORT = (n) => `🕯 Ko'r monstrlar hovuzi — 1-4 kishilik online horror. 👥 ${n} kishi o'ynagan`;

// Jami son bot profilidagi qisqa tavsifda saqlanadi (Render fayllarni o'chirsa ham yo'qolmaydi)
export async function loadTotal() {
  if (!TOKEN) return 0;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await api('getMyShortDescription', {});
      const m = /👥\s*(\d+)/.exec(r?.result?.short_description || '');
      return m ? parseInt(m[1], 10) : 0;
    } catch {
      await sleep(5000);
    }
  }
  return 0;
}

let lastSaved = -1;
export async function saveTotal(n) {
  if (!TOKEN || n === lastSaved) return;
  const r = await api('setMyShortDescription', { short_description: SHORT(n) });
  if (r?.ok) lastSaved = n;
}

const why = (e) => [e?.message, e?.cause?.code || e?.cause?.message].filter(Boolean).join(' / ');

function gameUrl(room) {
  return room ? `${APP_URL}/?room=${room}` : `${APP_URL}/`;
}

// ---------- Telegram Stars: maxsus kiyimlar ----------
// Narxni o'zgartirish uchun shu yerdagi "stars" sonini o'zgartiring.
export const SHOP = {
  horns: { title: '😈 Shayton shoxlari', desc: "SUKUNAT o'yinida qahramoningizga qizil shoxlar", stars: 25 },
  halo: { title: "😇 Nur halqasi", desc: "Qorong'ida yonib turadigan oltin halqa", stars: 25 },
};

export async function invoiceLink(item, userId) {
  const it = SHOP[item];
  if (!TOKEN || !it) return null;
  const r = await api('createInvoiceLink', {
    title: it.title,
    description: it.desc,
    payload: JSON.stringify({ item, u: String(userId).slice(0, 20) }),
    currency: 'XTR',
    prices: [{ label: it.title, amount: it.stars }],
  });
  return r?.ok ? r.result : null;
}

export async function handleUpdate(u) {
  // to'lovdan oldingi tekshiruv: 10 soniya ichida javob berish shart
  if (u.pre_checkout_query) {
    let ok = false;
    try { ok = !!SHOP[JSON.parse(u.pre_checkout_query.invoice_payload).item]; } catch {}
    try {
      await api('answerPreCheckoutQuery', ok
        ? { pre_checkout_query_id: u.pre_checkout_query.id, ok: true }
        : { pre_checkout_query_id: u.pre_checkout_query.id, ok: false, error_message: 'Bu mahsulot topilmadi' });
    } catch {}
    return;
  }
  const msg = u.message;
  if (!msg) return;
  if (msg.successful_payment) {
    let title = 'kiyim';
    try { title = SHOP[JSON.parse(msg.successful_payment.invoice_payload).item]?.title || title; } catch {}
    try { await api('sendMessage', { chat_id: msg.chat.id, text: `✨ Rahmat! ${title} o'yinda ochildi. "Kiyimlar" bo'limidan kiyib oling.` }); } catch {}
    return;
  }
  if (typeof msg.text !== 'string') return;
  const [cmd, payload] = msg.text.trim().split(/\s+/);
  const base = cmd.split('@')[0];
  if (base === '/paysupport' || base === '/terms') {
    try {
      await api('sendMessage', {
        chat_id: msg.chat.id,
        text: "💳 To'lovlar bo'yicha yordam: muammo bo'lsa, shu yerga yozing — to'lov sanasi va nima sotib olganingizni ko'rsating. Raqamli kiyimlar faqat o'yin ichidagi bezak; noto'g'ri to'lov bo'lsa, Stars qaytariladi.",
      });
    } catch {}
    return;
  }
  if (base !== '/start' && base !== '/play') return;
  const room = /^[A-Z]{4}$/.test(payload || '') ? payload : '';
  const st = statsSource();
  let live = '';
  if (st) {
    live = `\n\n🟢 Hozir online: <b>${st.on}</b> · 🎮 O'ynayapti: <b>${st.pl}</b>\n👥 Jami <b>${st.tot}</b> kishi hovuzga tushgan.`;
    if (st.wait > 0) live += `\n⚡ <b>${st.wait}</b> kishi tezkor o'yinda sherik kutyapti — sen ham kir!`;
    else live += st.pl > 0 ? '\nSen ham kir — ular yolg\'iz qolmasin!' : '\nBirinchi bo\'lib kir va do\'stlaringni chaqir!';
  }
  const text = room
    ? `🕯 Do'sting seni <b>${room}</b> xonasiga chaqiryapti.\n\nUlar ko'r... lekin hammasini eshitadi. Suvga tegma.`
    : "🕯 <b>SUKUNAT</b> — 1-4 kishilik horror o'yin.\n\nQorong'i hovuz, yerto'la va tunnel. Ko'r monstrlar faqat <b>tovushni</b> eshitadi.\nFonarik bilan yo'l top, kalitlarni yig' va chiqib ket.\n\nSuvga tushib ketsang — tezda chiq. Ular shamoldek tez." + live;
  for (let i = 0; i < 3; i++) {
    try {
      await api('sendMessage', {
        chat_id: msg.chat.id,
        text,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: "🎮 O'ynash", web_app: { url: gameUrl(room) } }]] },
      });
      return;
    } catch (e) {
      console.log('[bot] javob yuborilmadi:', why(e));
      await sleep(1500);
    }
  }
}

async function setup() {
  const me = await api('getMe');
  if (!me.ok) throw new Error('Token xato: ' + me.description);
  bot.username = me.result.username;
  console.log('[bot] @' + bot.username);
  await api('setMyCommands', { commands: [{ command: 'start', description: "O'yinni ochish" }, { command: 'paysupport', description: "To'lov bo'yicha yordam" }] });
  if (!APP_URL) return false;
  await api('setChatMenuButton', { menu_button: { type: 'web_app', text: "O'ynash", web_app: { url: gameUrl('') } } });
  const r = await api('setWebhook', { url: APP_URL + bot.hookPath, secret_token: bot.secret, allowed_updates: ['message', 'pre_checkout_query'] });
  console.log('[bot] webhook:', r.ok ? 'OK' : r.description);
  return true;
}

export async function startBot() {
  if (!TOKEN) {
    console.log("[bot] BOT_TOKEN yo'q — bot o'chirilgan (o'yin baribir ishlaydi)");
    return;
  }
  // Telegram'ga ulanguncha qayta-qayta urinadi (5s, 10s, 20s ... ko'pi bilan 2 daqiqa oraliq)
  let wait = 5000;
  for (let attempt = 1; ; attempt++) {
    try {
      const hooked = await setup();
      if (hooked) return;
      break; // APP_URL yo'q — pastda polling
    } catch (e) {
      const msg = why(e);
      console.log(`[bot] xato (${attempt}-urinish): ${msg} — ${wait / 1000}s dan keyin yana`);
      if (msg.startsWith('Token xato')) wait = Math.max(wait, 60000);
      await sleep(wait);
      wait = Math.min(wait * 2, 120000);
    }
  }
  // Lokal ishga tushirish: long polling
  try { await api('deleteWebhook', {}); } catch {}
  console.log("[bot] PUBLIC_URL yo'q — polling rejimi (faqat test uchun)");
  let offset = 0;
  for (;;) {
    try {
      const r = await api('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'pre_checkout_query'] }, 65000);
      if (!r.ok) { await sleep(5000); continue; }
      for (const u of r.result) {
        offset = u.update_id + 1;
        handleUpdate(u).catch(() => {});
      }
    } catch {
      await sleep(5000);
    }
  }
}

export function publicConfig() {
  return { bot: bot.username, app: APP_NAME };
}
