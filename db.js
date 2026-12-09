// Reyting (eng yaxshi natijalar) — Upstash Redis'da saqlanadi (bepul).
// Render sozlamalarida UPSTASH_REDIS_REST_URL va UPSTASH_REDIS_REST_TOKEN bo'lmasa,
// natijalar server xotirasida turadi (server qayta ishga tushsa o'chib ketadi).
const URL_ = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
export const dbOn = !!(URL_ && TOKEN);
const WEEK_TTL = 60 * 60 * 24 * 21;

async function pipe(cmds) {
  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(cmds),
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(j?.error || 'upstash');
  return j.map((x) => x.result);
}

// Hafta raqami (dushanbadan boshlanadi), masalan "2026-50"
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-${w}`;
}

// Ball: avval bosqich, keyin qiyinlik va "Jimjitlik", keyin tezlik
export function scoreOf(l, s, d, h) {
  return l * 100000 + d * 10000 + (h ? 30000 : 0) - Math.min(9999, s);
}

const mem = new Map(); // key -> Map(uid -> {score, info})
const memBoard = (k) => {
  if (!mem.has(k)) mem.set(k, new Map());
  return mem.get(k);
};

const keysNow = () => ['lb:all', 'lb:w:' + weekKey()];

export async function submitScore(uid, info, score) {
  const keys = keysNow();
  if (dbOn) {
    const olds = await pipe(keys.map((k) => ['ZSCORE', k, uid]));
    const cmds = [];
    keys.forEach((k, i) => {
      const old = olds[i] == null ? -Infinity : Number(olds[i]);
      if (score <= old) return;
      cmds.push(['ZADD', k, String(score), uid], ['HSET', k + ':i', uid, JSON.stringify(info)]);
      if (k.startsWith('lb:w:')) cmds.push(['EXPIRE', k, String(WEEK_TTL)], ['EXPIRE', k + ':i', String(WEEK_TTL)]);
    });
    if (cmds.length) await pipe(cmds);
    return;
  }
  for (const k of keys) {
    const b = memBoard(k);
    const old = b.get(uid);
    if (!old || score > old.score) b.set(uid, { score, info });
  }
}

export async function topScores(board, uid = '', n = 20) {
  const k = board === 'week' ? 'lb:w:' + weekKey() : 'lb:all';
  if (dbOn) {
    const [range, rank] = await pipe([['ZREVRANGE', k, '0', String(n - 1)], ['ZREVRANK', k, uid || '-']]);
    const ids = range || [];
    const rankN = rank == null ? null : Number(rank);
    const want = rankN != null && rankN >= n ? [...ids, uid] : ids;
    const infos = want.length ? (await pipe([['HMGET', k + ':i', ...want]]))[0] || [] : [];
    const parse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
    const rows = ids.map((id, i) => ({ ...parse(infos[i]), me: id === uid }));
    const mine = rankN == null ? null : { rank: rankN + 1, ...(rankN >= n ? parse(infos[ids.length]) : {}) };
    return { rows, mine, db: true };
  }
  const all = [...memBoard(k).entries()].sort((a, b) => b[1].score - a[1].score);
  const rows = all.slice(0, n).map(([id, v]) => ({ ...v.info, me: id === uid }));
  const idx = all.findIndex(([id]) => id === uid);
  return { rows, mine: idx >= 0 ? { rank: idx + 1, ...(idx >= n ? all[idx][1].info : {}) } : null, db: false };
}
