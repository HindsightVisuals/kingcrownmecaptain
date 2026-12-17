(() => {
'use strict';

/* ============================================================
   King Crown Me Captain — a Five Crowns score keeper.
   Everything lives in localStorage on this device.
   ============================================================ */

const KEY = 'kcmc.v1';
const NR = 11;
const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const COLORS = ['#f5c451', '#ff7a59', '#ff5d8f', '#c77dff', '#7c8cff', '#4cc9f0', '#2ec4a6', '#8bd450', '#f2a65a', '#e0e4f0'];
const EMOJI = ['', '👑', '🦊', '🐻', '🦉', '🐙', '🦄', '🐝', '🌵', '🔥', '⚡', '🌙', '🍀', '🎸', '🚀', '🧁', '🐢', '🦈', '🐧', '🌻'];

const app = document.getElementById('app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const f1 = n => (n == null || isNaN(n)) ? '—' : String(Math.round(n * 10) / 10);
const pct = n => (n == null || isNaN(n)) ? '—' : Math.round(n * 100) + '%';
const sum = a => a.reduce((x, y) => x + y, 0);
const day = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const wildName = r => ({ J: 'Jacks', Q: 'Queens', K: 'Kings' }[RANKS[r]] || RANKS[r] + 's');
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');

/* ---------- storage ---------- */
function validDb(d) { return d && Array.isArray(d.players) && Array.isArray(d.games); }
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (validDb(d)) return d; } catch (e) { /* fresh start */ }
  return { v: 1, players: [], games: [], current: null };
}
let db = load();

/* ---------- games played on paper before the app existed ----------
   Added once per device. Who went out wasn't recorded, so `out` is null. */
const SEEDS = [{
  key: '2026-12-17-game-1', at: new Date(2026, 11, 17, 20, 0).getTime(),
  scores: {
    Adam: [0, 0, 9, 0, 4, 3, 0, 6, 0, 6, 0],
    Maddi: [0, 32, 8, 0, 0, 0, 0, 37, 22, 0, 21],
    Dad: [24, 31, 0, 50, 0, 3, 29, 7, 6, 0, 3],
    Mom: [20, 6, 6, 9, 4, 16, 0, 3, 0, 7, 9],
    Nick: [23, 33, 7, 38, 24, 31, 17, 0, 0, 38, 10],
    Christian: [17, 23, 6, 0, 20, 0, 41, 4, 25, 18, 11]
  }
}];
function applySeeds() {
  db.seeds = db.seeds || [];
  let changed = false;
  SEEDS.filter(sd => !db.seeds.includes(sd.key)).forEach(sd => {
    const ids = Object.keys(sd.scores).map(name => {
      let p = db.players.find(x => x.name.trim().toLowerCase() === name.toLowerCase());
      if (!p) { p = { id: uid(), createdAt: Date.now(), archived: false, name, group: '', color: COLORS[db.players.length % COLORS.length], emoji: '' }; db.players.push(p); }
      return p.id;
    });
    const names = Object.keys(sd.scores);
    const rounds = RANKS.map((_, i) => ({ out: null, at: sd.at, scores: Object.fromEntries(ids.map((id, k) => [id, sd.scores[names[k]][i]])) }));
    db.games.push({ id: 'seed-' + sd.key, startedAt: sd.at, finishedAt: sd.at, playerIds: ids, firstDealer: 0, rounds, status: 'done' });
    db.seeds.push(sd.key); changed = true;
  });
  return changed;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage full or blocked */ } };

const ui = { sheet: null, ng: null, sort: 'wins', group: null };
let lastKey = '', lastSheet = '';

const P = id => db.players.find(p => p.id === id) || { id, name: 'Unknown', color: '#98a2c0', emoji: '' };
const cur = () => db.games.find(g => g.id === db.current) || null;
const doneGames = () => db.games.filter(g => g.status === 'done').sort((a, b) => b.finishedAt - a.finishedAt);
const activePlayers = () => db.players.filter(p => !p.archived);

function av(p, cls = '') {
  const e = p.emoji;
  return `<span class="av ${e ? 'emo' : ''} ${cls}" style="--c:${esc(p.color)}">${e ? esc(e) : esc((p.name || '?').trim().charAt(0).toUpperCase())}</span>`;
}

/* ---------- game maths ---------- */
function totalsOf(g, upto = g.rounds.length) {
  const t = {};
  g.playerIds.forEach(id => t[id] = 0);
  g.rounds.slice(0, upto).forEach(r => g.playerIds.forEach(id => t[id] += r.scores[id] || 0));
  return t;
}
function standings(g, upto = g.rounds.length) {
  const t = totalsOf(g, upto);
  const rows = g.playerIds.map((id, seat) => ({ id, seat, total: t[id] }));
  rows.forEach(a => a.rank = 1 + rows.filter(b => b.total < a.total).length);
  return rows.sort((a, b) => a.total - b.total || a.seat - b.seat);
}
const dealerOf = (g, r) => g.playerIds[(g.firstDealer + r) % g.playerIds.length];
const starterOf = (g, r) => g.playerIds[(g.firstDealer + r + 1) % g.playerIds.length];
// Everyone else lays down in turn order after the player who went out.
function entryOrder(g, out) {
  const n = g.playerIds.length, i = g.playerIds.indexOf(out), o = [];
  for (let k = 1; k < n; k++) o.push(g.playerIds[(i + k) % n]);
  return o;
}
const exprVal = e => sum((e || '').split('+').filter(Boolean).map(Number));
const restPhase = g => g.status === 'done' ? 'final' : 'table';

function careerStats(skipId) {
  const S = {};
  const get = id => S[id] || (S[id] = { id, games: 0, wins: 0, finals: [], placeSum: 0, rounds: 0, roundSum: 0, outs: 0, outRounds: 0, caughtSum: 0, caughtN: 0, maxRound: 0, byRound: RANKS.map(() => ({ s: 0, n: 0 })) });
  doneGames().filter(g => g.id !== skipId).reverse().forEach(g => {
    const st = standings(g);
    st.forEach(row => {
      const s = get(row.id);
      s.games++; s.finals.push(row.total); s.placeSum += row.rank;
      if (row.rank === 1) s.wins++;
    });
    g.rounds.forEach((r, i) => g.playerIds.forEach(id => {
      const s = get(id), sc = r.scores[id] || 0;
      s.rounds++; s.roundSum += sc; s.byRound[i].s += sc; s.byRound[i].n++;
      if (r.out) { s.outRounds++; if (r.out === id) s.outs++; else { s.caughtSum += sc; s.caughtN++; } }
      if (sc > s.maxRound) s.maxRound = sc;
    }));
  });
  Object.values(S).forEach(s => {
    s.winRate = s.games ? s.wins / s.games : null;
    s.avgFinal = s.games ? sum(s.finals) / s.games : null;
    s.best = s.games ? Math.min(...s.finals) : null;
    s.worst = s.games ? Math.max(...s.finals) : null;
    s.avgRound = s.rounds ? s.roundSum / s.rounds : null;
    s.outRate = s.outRounds ? s.outs / s.outRounds : null;
    s.avgCaught = s.caughtN ? s.caughtSum / s.caughtN : null;
    s.avgPlace = s.games ? s.placeSum / s.games : null;
  });
  return S;
}

/* ---------- routing ---------- */
const route = () => (location.hash.replace(/^#\/?/, '') || 'home').split('/');
const go = h => { if (location.hash === h) render(); else location.hash = h; };

/* ---------- icons ---------- */
const CROWN = `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset="1" stop-color="#f5c451"/></linearGradient></defs><path fill="url(#cg)" d="M8 46 4 20l14 10 14-20 14 20 14-10-4 26z"/><rect x="8" y="49" width="48" height="6" rx="3" fill="url(#cg)"/><circle cx="4" cy="18" r="4" fill="#fff3cf"/><circle cx="32" cy="8" r="4.5" fill="#fff3cf"/><circle cx="60" cy="18" r="4" fill="#fff3cf"/></svg>`;
const IC = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/></svg>',
  players: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.900 6.500 5.500"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.700.8 2.700 2.500 3 5.200"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20v-7M12 20V5M19 20v-10"/></svg>'
};

function nav(active) {
  const a = (k, h, label) => `<a href="${h}" class="${active === k ? 'on' : ''}">${IC[k]}${active === k ? `<span>${label}</span>` : ''}</a>`;
  return `<nav class="nav">${a('home', '#/', 'Home')}${a('players', '#/players', 'Players')}${a('history', '#/history', 'Games')}${a('stats', '#/stats', 'Stats')}</nav>`;
}

/* ============================================================
   Views
   ============================================================ */

function viewHome() {
  const g = cur(), games = doneGames(), cs = careerStats();
  let resume = '';
  if (g) {
    const done = g.status === 'done';
    const r = Math.min(g.rounds.length, NR - 1);
    resume = `<button class="card resume row" data-act="resume" style="width:100%;text-align:left">
      <div class="big-n num">${done ? '🏁' : RANKS[r] + 's'}</div>
      <div class="grow"><div class="eyebrow">${done ? 'Game finished' : 'Game in progress'}</div>
        <div style="font-weight:800;font-size:20px">${done ? 'See the results' : `Round: ${wildName(r)}`}</div>
        <div class="avs" style="margin-top:8px">${g.playerIds.map(id => av(P(id), 'sm')).join('')}</div></div>
      <div style="font-size:26px;color:var(--gold)">›</div></button>`;
  }
  const top = Object.values(cs).filter(s => s.games).sort((a, b) => b.wins - a.wins || a.avgFinal - b.avgFinal).slice(0, 3);
  const last = games[0];
  return `
    <div class="hero">${CROWN}<h1>King Crown Me<b>Captain</b></h1><p class="muted" style="margin-top:8px">Five Crowns score keeper</p></div>
    <div class="stack" style="margin-top:22px">
      ${resume}
      <button class="btn ${g ? '' : 'gold'} big block" data-act="new-game">${g ? 'Start a different game' : 'New game'}</button>
    </div>
    ${top.length ? `<div class="section"><span class="eyebrow">Crown race</span><div class="stack">${top.map((s, i) => `
      <a class="item" href="#/player/${s.id}" style="text-decoration:none;color:inherit"><span class="rank ${i ? '' : 'r1'}">${i ? i + 1 : '👑'}</span>${av(P(s.id))}
      <div class="grow"><div class="name ell">${esc(P(s.id).name)}</div><div class="sub">${s.games} game${s.games > 1 ? 's' : ''} · avg ${f1(s.avgFinal)}</div></div>
      <div class="val num">${s.wins}<small>win${s.wins === 1 ? '' : 's'}</small></div></a>`).join('')}</div></div>` : ''}
    ${last ? `<div class="section"><span class="eyebrow">Last game</span>${gameCard(last)}</div>` : ''}
    ${!db.players.length ? `<div class="section"><div class="empty"><b>Welcome aboard, Captain</b>Add the family as players, then deal the first hand.</div></div>` : ''}
    <div class="section" style="text-align:center"><a href="#/settings" class="muted" style="font-size:14px;font-weight:600">Backup &amp; settings</a></div>`;
}

function gameCard(g) {
  const st = standings(g), w = st.filter(r => r.rank === 1);
  return `<a class="item" href="#/g/${g.id}" style="text-decoration:none;color:inherit">
    ${av(P(w[0].id))}<div class="grow"><div class="name ell">${w.map(r => esc(P(r.id).name)).join(' & ')} won</div>
    <div class="sub ell">${day(g.finishedAt)} · ${st.map(r => `${esc(P(r.id).name)} ${r.total}`).join(' · ')}</div></div>
    <div class="val num">${w[0].total}<small>pts</small></div></a>`;
}

function viewPlayers() {
  const cs = careerStats();
  const groups = {};
  db.players.forEach(p => (groups[p.archived ? 'Archived' : (p.group || 'Players')] ||= []).push(p));
  const names = Object.keys(groups).sort((a, b) => (a === 'Archived') - (b === 'Archived') || a.localeCompare(b));
  return `<div class="head"><h1 class="title">Players</h1><button class="btn gold sm" data-act="add-player">+ Add</button></div>
    ${names.length ? names.map(n => `<div class="section"><span class="eyebrow">${esc(n)}</span><div class="stack">${groups[n].map(p => {
      const s = cs[p.id];
      return `<a class="item ${p.archived ? 'dim' : ''}" href="#/player/${p.id}" style="text-decoration:none;color:inherit">${av(p)}
        <div class="grow"><div class="name ell">${esc(p.name)}</div><div class="sub">${s ? `${s.games} game${s.games > 1 ? 's' : ''} · ${s.wins} win${s.wins === 1 ? '' : 's'} · avg ${f1(s.avgFinal)}` : 'No games yet'}</div></div>
        <span class="muted" style="font-size:22px">›</span></a>`;
    }).join('')}</div></div>`).join('') : `<div class="empty"><b>No players yet</b>Add everyone who'll be at the table. No logins, just names.</div>`}`;
}

function viewPlayer(id) {
  const p = db.players.find(x => x.id === id);
  if (!p) return `<div class="head"><a class="icon-btn" href="#/players">‹</a></div><div class="empty"><b>Player not found</b></div>`;
  const s = careerStats()[id];
  const games = doneGames().filter(g => g.playerIds.includes(id)).slice(0, 8);
  const tile = (v, l, hl) => `<div class="tile ${hl ? 'hl' : ''}"><b class="num">${v}</b><span>${l}</span></div>`;
  const mx = s ? Math.max(1, ...s.byRound.map(b => b.n ? b.s / b.n : 0)) : 1;
  return `<div class="head"><a class="icon-btn" href="#/players" style="text-decoration:none;color:inherit">‹</a><span class="grow"></span><button class="btn sm" data-act="edit-player" data-id="${p.id}">Edit</button></div>
    <div style="text-align:center">${av(p, 'xl')}<h1 class="title" style="margin-top:12px">${esc(p.name)}</h1>
      <p class="muted">${esc(p.group || '')}${p.archived ? ' · Archived' : ''}</p></div>
    ${s ? `
    <div class="section"><div class="tiles">
      ${tile(s.wins, 'Wins', 1)}${tile(pct(s.winRate), 'Win rate')}${tile(s.games, 'Games')}
      ${tile(f1(s.avgFinal), 'Avg final score', 1)}${tile(s.best, 'Best game')}${tile(s.worst, 'Worst game')}
      ${tile(f1(s.avgRound), 'Avg per round', 1)}${tile(s.outs, 'Times went out')}${tile(pct(s.outRate), 'Go-out rate')}
      ${tile(f1(s.avgCaught), 'Avg when caught')}${tile(s.maxRound, 'Worst round')}${tile(f1(s.avgPlace), 'Avg finish')}
    </div></div>
    <div class="section"><span class="eyebrow">Average score by wild card</span><div class="card"><div class="bars" style="--c:${esc(p.color)}">
      ${s.byRound.map((b, i) => { const v = b.n ? b.s / b.n : 0; return `<div class="bar"><b class="num">${b.n ? Math.round(v) : ''}</b><i style="height:${Math.round(v / mx * 100)}%"></i><em>${RANKS[i]}</em></div>`; }).join('')}
    </div></div></div>
    <div class="section"><span class="eyebrow">Recent games</span><div class="stack">${games.map(g => {
      const row = standings(g).find(r => r.id === id);
      return `<a class="item" href="#/g/${g.id}" style="text-decoration:none;color:inherit"><span class="rank ${row.rank === 1 ? 'r1' : ''}">${row.rank === 1 ? '👑' : ord(row.rank)}</span>
        <div class="grow"><div class="name">${day(g.finishedAt)}</div><div class="sub">${g.playerIds.length} players</div></div><div class="val num">${row.total}</div></a>`;
    }).join('')}</div></div>` : `<div class="section"><div class="empty"><b>No finished games yet</b>Stats show up after ${esc(p.name)}'s first full game.</div></div>`}`;
}

function viewNew() {
  const ng = ui.ng || (ui.ng = { sel: [], dealer: null });
  ng.sel = ng.sel.filter(id => activePlayers().some(p => p.id === id));
  if (!ng.sel.includes(ng.dealer)) ng.dealer = ng.sel[0] || null;
  const rest = activePlayers().filter(p => !ng.sel.includes(p.id));
  return `<div class="head"><a class="icon-btn" href="#/" style="text-decoration:none;color:inherit">‹</a><h1 class="title">New game</h1></div>
    <span class="eyebrow">Seating order · clockwise</span>
    <div class="stack" style="margin-top:10px">${ng.sel.length ? ng.sel.map((id, i) => {
      const p = P(id);
      return `<div class="item"><span class="seat num">${i + 1}</span>${av(p, 'sm')}<div class="grow name ell">${esc(p.name)}</div>
        <button class="mini" data-act="ng-move" data-id="${id}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move up">▲</button>
        <button class="mini" data-act="ng-move" data-id="${id}" data-d="1" ${i < ng.sel.length - 1 ? '' : 'disabled'} aria-label="Move down">▼</button>
        <button class="mini" data-act="ng-toggle" data-id="${id}" aria-label="Remove">✕</button></div>`;
    }).join('') : `<div class="empty">Tap players below in the order they're sitting.</div>`}</div>
    ${ng.sel.length > 1 ? `<div class="section"><span class="eyebrow">Who deals first?</span><div class="chips">${ng.sel.map(id => `<button class="chip ${ng.dealer === id ? 'on' : ''}" data-act="ng-dealer" data-id="${id}">${esc(P(id).name)}</button>`).join('')}</div></div>` : ''}
    <div class="section"><span class="eyebrow">Tap to seat</span><div class="pick">
      ${rest.map(p => `<button data-act="ng-toggle" data-id="${p.id}">${av(p)}<span>${esc(p.name)}</span></button>`).join('')}
      <button class="add" data-act="add-player"><span style="font-size:26px">＋</span><span>New player</span></button></div></div>
    <div class="sticky"><button class="btn gold big block" data-act="ng-start" ${ng.sel.length < 2 ? 'disabled' : ''}>${ng.sel.length < 2 ? 'Pick at least 2 players' : `Deal the 3s · ${ng.sel.length} players`}</button></div>`;
}

/* ---------- in-game ---------- */
function viewGame(g) {
  const ph = g.ui.phase;
  if (ph === 'who') return viewWho(g);
  if (ph === 'entry') return viewEntry(g);
  if (ph === 'review') return viewReview(g);
  if (ph === 'recap') return viewRecap(g);
  if (ph === 'final') return viewFinal(g, true);
  return viewTable(g);
}

function pips(n) { return `<div class="pips">${RANKS.map((_, i) => `<i class="${i < n ? 'done' : i === n ? 'now' : ''}"></i>`).join('')}</div>`; }

function viewTable(g) {
  const r = g.rounds.length, st = standings(g), lead = st.filter(x => x.rank === 1);
  const d = P(dealerOf(g, r)), s = P(starterOf(g, r));
  return `<div class="table">
    <div class="topbar"><button class="icon-btn" data-act="go-home" aria-label="Home">⌂</button>${pips(r)}<button class="icon-btn" data-act="menu" aria-label="Game menu">⋯</button></div>
    <div class="stage">
      <div class="eyebrow">Round</div>
      <div class="round-n num">${RANKS[r]}<small>s</small></div>
      <div class="of">${wildName(r)} are wild</div>
      <div class="facts"><div class="fact"><b class="num">${r + 3}</b><span>Cards each</span></div><div class="fact"><b class="num">${NR - r - 1}</b><span>${NR - r - 1 === 1 ? 'Round' : 'Rounds'} to go</span></div></div>
      <div class="dealer">${av(d, 'sm')}<span><b>${esc(d.name)}</b> deals · <b>${esc(s.name)}</b> starts</span></div>
    </div>
    ${r ? `<button class="leader" data-act="board" data-tab="standings">${av(P(lead[0].id), 'sm')}<span class="ell">${lead.length > 1 ? `Tied: <b>${lead.map(x => esc(P(x.id).name)).join(' &amp; ')}</b>` : `<b>${esc(P(lead[0].id).name)}</b> leads`}</span><span class="pts num">${lead[0].total}</span></button>` : ''}
    <div class="actions">
      <button class="btn gold big block" data-act="went-out">Someone went out</button>
      <div class="trio"><button class="btn" data-act="board" data-tab="standings">Standings</button><button class="btn" data-act="board" data-tab="scores">Scores</button><button class="btn" data-act="board" data-tab="stats">Stats</button></div>
    </div></div>`;
}

function flowTop(g, back) {
  const r = g.ui.editRound != null ? g.ui.editRound : g.rounds.length;
  return `<div class="topbar"><button class="icon-btn" data-act="${back}" aria-label="Back">‹</button>
    <div class="grow" style="text-align:center"><div class="eyebrow">${g.ui.editRound != null ? 'Editing ' : ''}Round: ${wildName(r)}</div></div>
    <button class="icon-btn" data-act="flow-cancel" aria-label="Cancel">✕</button></div>`;
}

function viewWho(g) {
  return `<div class="flow">${flowTop(g, 'flow-cancel')}
    <h2>Who went out?</h2><p class="lede">They score zero. Everyone else gets one last turn.</p>
    <div class="who">${g.playerIds.map(id => { const p = P(id); return `<button data-act="pick-out" data-id="${id}" style="--c:${esc(p.color)}">${av(p, 'lg')}<span>${esc(p.name)}</span></button>`; }).join('')}</div></div>`;
}

function viewEntry(g) {
  const u = g.ui, order = entryOrder(g, u.out), id = order[u.idx], p = P(id), o = P(u.out);
  const v = exprVal(u.expr), has = /\d/.test(u.expr || '');
  const left = order.filter(x => x !== id && u.scores[x] == null).length;
  const nxt = order.find((x, i) => i > u.idx && u.scores[x] == null) || order.find(x => x !== id && u.scores[x] == null);
  return `<div class="flow">${flowTop(g, 'back-who')}
    <div class="order" style="margin-top:12px">
      <button class="out" data-act="back-who">${av(o, 'sm')}<span>${esc(o.name)} went out</span></button>
      ${order.map(x => { const q = P(x); return `<button class="${x === id ? 'now' : ''}" data-act="entry-jump" data-id="${x}" style="--c:${esc(q.color)}">${av(q, 'sm')}<span>${esc(q.name)}</span>${u.scores[x] != null && x !== id ? `<b class="num">${u.scores[x]}</b>` : ''}</button>`; }).join('')}
    </div>
    <div class="who-now">${av(p, 'lg')}<div class="nm">${esc(p.name)}</div>
      <div class="readout num ${has ? '' : 'zero'}">${has ? v : 0}</div>
      <div class="expr num">${(u.expr || '').includes('+') ? esc(u.expr.replace(/\+/g, ' + ')) : 'points left in hand'}</div></div>
    <div class="quick"><button class="chip" data-act="key" data-k="q20">Wild +20</button><button class="chip" data-act="key" data-k="q50">Joker +50</button><button class="chip" data-act="key" data-k="clr">Clear</button></div>
    <div class="pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(k => `<button data-act="key" data-k="${k}">${k}</button>`).join('')}
      <button class="op" data-act="key" data-k="+">+</button><button data-act="key" data-k="0">0</button><button class="op" data-act="key" data-k="bk" aria-label="Delete">⌫</button></div>
    <button class="btn gold big block" data-act="entry-next" ${has ? '' : 'disabled'}>${left && nxt ? `Next · ${esc(P(nxt).name)}` : 'Review round'}</button></div>`;
}

function viewReview(g) {
  const u = g.ui, order = entryOrder(g, u.out), o = P(u.out);
  return `<div class="flow">${flowTop(g, 'review-back')}
    <h2>Look right?</h2><p class="lede">Tap anyone to fix their score.</p>
    <div class="stack">
      <button class="item" data-act="back-who">${av(o)}<div class="grow"><div class="name ell">${esc(o.name)}</div><div class="sub"><span class="tag">Went out</span></div></div><div class="val num" style="color:var(--gold)">0</div></button>
      ${order.map(id => { const p = P(id); return `<button class="item" data-act="entry-jump" data-id="${id}">${av(p)}<div class="grow"><div class="name ell">${esc(p.name)}</div></div><div class="val num">${u.scores[id]}</div></button>`; }).join('')}
    </div><span class="grow"></span>
    <button class="btn gold big block" data-act="save-round" style="margin-top:18px">${u.editRound != null ? 'Save changes' : 'Save round'}</button></div>`;
}

function standingRows(g, upto = g.rounds.length, withMove = false, plain = false) {
  const st = standings(g, upto), prev = withMove && upto > 1 ? standings(g, upto - 1) : null, lead = st[0].total, last = plain ? null : g.rounds[upto - 1];
  return st.map(row => {
    const p = P(row.id), pr = prev && prev.find(x => x.id === row.id), mv = pr ? pr.rank - row.rank : 0;
    const sub = [];
    if (last) sub.push(last.out === row.id ? '<span class="tag">Went out</span>' : `+${last.scores[row.id] || 0} this round`);
    if (row.total > lead) sub.push(`${row.total - lead} back`);
    return `<div class="item"><span class="rank ${row.rank === 1 ? 'r1' : ''}">${row.rank === 1 && upto ? '👑' : row.rank}</span>${av(p)}
      <div class="grow"><div class="name ell">${esc(p.name)} ${mv ? `<span class="move ${mv > 0 ? 'up' : 'down'}">${mv > 0 ? '▲' : '▼'}${Math.abs(mv)}</span>` : ''}</div><div class="sub">${sub.join(' · ')}</div></div>
      <div class="val num">${row.total}</div></div>`;
  }).join('');
}

function viewRecap(g) {
  const n = g.rounds.length, over = n >= NR;
  return `<div class="flow"><div class="topbar">${pips(n)}</div>
    <h2>${wildName(n - 1)} done</h2><p class="lede">${esc(P(g.rounds[n - 1].out).name)} went out.</p>
    <div class="stack">${standingRows(g, n, true)}</div><span class="grow"></span>
    <div class="stack" style="margin-top:18px">
      <button class="btn gold big block" data-act="next-round">${over ? 'Crown the winner 👑' : `Next round: ${wildName(n)}`}</button>
      <button class="btn ghost block" data-act="edit-round" data-i="${n - 1}">Fix this round</button></div></div>`;
}

function scoreboard(g, editable) {
  const t = totalsOf(g), best = Math.min(...Object.values(t));
  const live = g.status !== 'done';
  return `<div class="board-wrap"><table class="board"><thead><tr><th></th>${g.playerIds.map(id => `<th>${av(P(id), 'sm')}<div>${esc(P(id).name)}</div></th>`).join('')}</tr></thead>
    <tbody>${RANKS.map((rk, i) => {
      const r = g.rounds[i];
      if (!r && !live) return '';
      return `<tr ${r && editable ? `class="tap" data-act="edit-round" data-i="${i}"` : ''}><td class="rd">${rk}</td>${g.playerIds.map(id => !r ? '<td class="todo">·</td>' : r.out === id ? '<td class="out"><span>0</span></td>' : `<td>${r.scores[id] || 0}</td>`).join('')}</tr>`;
    }).join('')}</tbody>
    <tfoot><tr><td class="rd">Σ</td>${g.playerIds.map(id => `<td class="${g.rounds.length && t[id] === best ? 'best' : ''}">${t[id]}</td>`).join('')}</tr></tfoot></table></div>
    ${editable && g.rounds.length ? '<p class="muted" style="font-size:13px;text-align:center;margin-top:10px">Tap a round to fix it. Gold circle = went out.</p>' : ''}`;
}

function chart(g) {
  const n = g.rounds.length;
  if (n < 2) return '';
  const W = 340, H = 180, L = 30, R = 10, T = 10, B = 22;
  const series = g.playerIds.map(id => { let c = 0; return { id, pts: [0, ...g.rounds.map(r => c += r.scores[id] || 0)] }; });
  const max = Math.max(10, ...series.map(s => s.pts[n]));
  const x = i => L + (W - L - R) * i / n, y = v => H - B - (H - T - B) * v / max;
  const ticks = [0, Math.round(max / 2), max];
  return `<div class="card"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Running totals by round">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.08)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="#98a2c0">${v}</text>`).join('')}
    ${g.rounds.map((_, i) => `<text x="${x(i + 1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#98a2c0">${RANKS[i]}</text>`).join('')}
    ${series.map(s => `<polyline fill="none" stroke="${esc(P(s.id).color)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${s.pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/><circle cx="${x(n)}" cy="${y(s.pts[n])}" r="4" fill="${esc(P(s.id).color)}" stroke="#161d36" stroke-width="2"/>`).join('')}
    </svg><div class="legend">${g.playerIds.map(id => `<span><i style="--c:${esc(P(id).color)}"></i>${esc(P(id).name)}</span>`).join('')}</div>
    <p class="muted" style="font-size:12px;margin-top:8px">Running total by round. Lower is better.</p></div>`;
}

function gameStats(g) {
  const n = g.rounds.length, cs = careerStats(g.id);
  if (!n) return `<div class="empty"><b>Nothing yet</b>Stats appear after the first round.</div>`;
  return `<div class="stack">${standings(g).map(row => {
    const p = P(row.id), sc = g.rounds.map(r => r.scores[row.id] || 0), outs = g.rounds.filter(r => r.out === row.id).length, c = cs[row.id];
    const avg = row.total / n, d = c && c.avgRound != null ? avg - c.avgRound : null;
    return `<div class="card"><div class="row" style="margin-bottom:12px">${av(p, 'sm')}<b class="grow ell" style="font-size:17px">${esc(p.name)}</b><span class="num" style="font-weight:800;font-size:20px">${row.total}</span></div>
      <div class="tiles" style="grid-template-columns:repeat(4,1fr);gap:6px">
        <div><b class="num" style="font-size:20px">${f1(avg)}</b><div class="muted" style="font-size:11px">avg / round</div></div>
        <div><b class="num" style="font-size:20px">${g.rounds.some(r => !r.out) ? '—' : outs}</b><div class="muted" style="font-size:11px">went out</div></div>
        <div><b class="num" style="font-size:20px">${Math.max(...sc)}</b><div class="muted" style="font-size:11px">worst round</div></div>
        <div><b class="num" style="font-size:20px;color:${d == null ? 'inherit' : d <= 0 ? 'var(--good)' : 'var(--bad)'}">${d == null ? '—' : (d > 0 ? '+' : '') + f1(d)}</b><div class="muted" style="font-size:11px">vs usual avg</div></div>
      </div></div>`;
  }).join('')}${chart(g)}</div>`;
}

function viewFinal(g, live) {
  const st = standings(g), w = st.filter(r => r.rank === 1);
  return `<div class="view-pad">
    ${live ? '' : `<div class="head"><a class="icon-btn" href="#/history" style="text-decoration:none;color:inherit">‹</a><span class="muted">${day(g.finishedAt)}</span><button class="icon-btn" data-act="del-game" data-id="${g.id}" aria-label="Delete game">🗑</button></div>`}
    <div class="champ"><div class="crown">👑</div><div style="margin-top:10px">${w.map(r => av(P(r.id), 'xl')).join(' ')}</div>
      <h2>${w.map(r => esc(P(r.id).name)).join(' &amp; ')}</h2><p>${w.length > 1 ? 'share the crown' : 'is crowned Captain'} · ${w[0].total} points</p></div>
    <div class="section"><span class="eyebrow">Final standings</span><div class="stack">${standingRows(g, g.rounds.length, false, true)}</div></div>
    <div class="section"><span class="eyebrow">Scorecard</span>${scoreboard(g, live)}</div>
    <div class="section"><span class="eyebrow">The story of the game</span>${gameStats(g)}</div>
    ${live ? `<div class="section stack"><button class="btn gold big block" data-act="rematch">Rematch</button><button class="btn block" data-act="finish-home">Done</button></div>` : ''}</div>`;
}

function viewHistory() {
  const games = doneGames();
  return `<div class="head"><h1 class="title">Games</h1><span class="muted num">${games.length} played</span></div>
    ${games.length ? `<div class="stack">${games.map(gameCard).join('')}</div>` : `<div class="empty"><b>No finished games</b>Every game you finish is saved here.</div>`}`;
}

const SORTS = {
  wins: ['Wins', s => s.wins, -1, s => s.wins],
  rate: ['Win %', s => s.winRate, -1, s => pct(s.winRate)],
  avg: ['Avg score', s => s.avgFinal, 1, s => f1(s.avgFinal)],
  round: ['Avg / round', s => s.avgRound, 1, s => f1(s.avgRound)],
  outs: ['Goes out', s => s.outRate, -1, s => pct(s.outRate)],
  best: ['Best game', s => s.best, 1, s => s.best]
};

function viewStats() {
  const cs = careerStats(), games = doneGames();
  if (!games.length) return `<div class="head"><h1 class="title">Stats</h1></div><div class="empty"><b>Stats are waiting</b>Finish a game and the leaderboard fills in.</div>`;
  const groups = [...new Set(db.players.map(p => p.group).filter(Boolean))].sort();
  if (ui.group && !groups.includes(ui.group)) ui.group = null;
  const [, key, dir, show] = SORTS[ui.sort];
  const rows = Object.values(cs).filter(s => s.games && (!ui.group || P(s.id).group === ui.group)).sort((a, b) => (key(a) - key(b)) * dir || b.games - a.games);
  // records
  let low = null, high = null, hit = null;
  games.forEach(g => {
    standings(g).forEach(r => { if (!low || r.total < low.v) low = { v: r.total, id: r.id, g }; if (!high || r.total > high.v) high = { v: r.total, id: r.id, g }; });
    g.rounds.forEach((r, i) => g.playerIds.forEach(id => { const v = r.scores[id] || 0; if (!hit || v > hit.v) hit = { v, id, g, i }; }));
  });
  const rec = (label, x, extra) => `<a class="item" href="#/g/${x.g.id}" style="text-decoration:none;color:inherit">${av(P(x.id))}<div class="grow"><div class="sub">${label}</div><div class="name ell">${esc(P(x.id).name)}</div><div class="sub">${extra || day(x.g.finishedAt)}</div></div><div class="val num">${x.v}</div></a>`;
  const gs = groups.map(n => { const m = Object.values(cs).filter(s => s.games && P(s.id).group === n); return { n, wins: sum(m.map(s => s.wins)), games: sum(m.map(s => s.games)), tot: sum(m.map(s => sum(s.finals))) }; }).filter(x => x.games);
  return `<div class="head"><h1 class="title">Stats</h1><span class="muted num">${games.length} game${games.length > 1 ? 's' : ''}</span></div>
    <div class="chips">${Object.entries(SORTS).map(([k, v]) => `<button class="chip ${ui.sort === k ? 'on' : ''}" data-act="sort" data-k="${k}">${v[0]}</button>`).join('')}</div>
    ${groups.length > 1 ? `<div class="chips" style="margin-top:8px"><button class="chip ${ui.group ? '' : 'on'}" data-act="group" data-k="">Everyone</button>${groups.map(n => `<button class="chip ${ui.group === n ? 'on' : ''}" data-act="group" data-k="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
    <div class="stack" style="margin-top:14px">${rows.map((s, i) => `<a class="item" href="#/player/${s.id}" style="text-decoration:none;color:inherit"><span class="rank ${i ? '' : 'r1'}">${i + 1}</span>${av(P(s.id))}
      <div class="grow"><div class="name ell">${esc(P(s.id).name)}</div><div class="sub">${s.games} game${s.games > 1 ? 's' : ''} · ${s.wins} win${s.wins === 1 ? '' : 's'} · avg ${f1(s.avgFinal)}</div></div>
      <div class="val num">${show(s)}<small>${SORTS[ui.sort][0].toLowerCase()}</small></div></a>`).join('')}</div>
    ${gs.length > 1 ? `<div class="section"><span class="eyebrow">Family face-off</span><div class="stack">${gs.sort((a, b) => a.tot / a.games - b.tot / b.games).map(x => `<div class="item"><div class="grow"><div class="name ell">${esc(x.n)}</div><div class="sub">${x.wins} win${x.wins === 1 ? '' : 's'}</div></div><div class="val num">${f1(x.tot / x.games)}<small>avg score</small></div></div>`).join('')}</div></div>` : ''}
    <div class="section"><span class="eyebrow">Record book</span><div class="stack">
      ${rec('Lowest game ever', low)}${rec('Highest game ever', high)}${rec('Biggest single round', hit, `${wildName(hit.i)} wild · ${day(hit.g.finishedAt)}`)}</div></div>`;
}

function viewSettings() {
  return `<div class="head"><a class="icon-btn" href="#/" style="text-decoration:none;color:inherit">‹</a><h1 class="title">Settings</h1></div>
    <div class="card"><b>Your data stays on this device</b><p class="muted" style="margin-top:6px;font-size:14px">Players, games and stats are saved in this browser. Back up to a file to move to another phone or keep a copy.</p></div>
    <div class="stack" style="margin-top:14px">
      <button class="btn block" data-act="export">Download backup</button>
      <label class="btn block">Restore from backup<input type="file" accept="application/json,.json" id="import" hidden></label>
      <button class="btn block danger" data-act="wipe">Erase everything</button></div>
    <p class="muted" style="text-align:center;font-size:13px;margin-top:22px">${db.players.length} players · ${db.games.length} games</p>`;
}

/* ---------- sheets ---------- */
function sheetHtml() {
  const s = ui.sheet;
  if (!s) return '';
  let body = '';
  if (s.type === 'player') {
    const d = s.draft, groups = [...new Set(db.players.map(p => p.group).filter(Boolean))];
    const existing = s.id && db.players.find(p => p.id === s.id);
    const used = existing && db.games.some(g => g.playerIds.includes(s.id));
    body = `<div class="row" style="margin-bottom:16px">${av(d.name ? d : { ...d, name: '?' }, 'lg')}<h2 class="title grow">${s.id ? 'Edit player' : 'New player'}</h2></div>
      <label class="field"><span>Name</span><input class="input" id="pf-name" value="${esc(d.name)}" maxlength="18" placeholder="e.g. Grandma Jo" autocomplete="off" enterkeyhint="done"></label>
      <label class="field"><span>Family or group (optional)</span><input class="input" id="pf-group" value="${esc(d.group)}" maxlength="22" placeholder="e.g. Tarr family" autocomplete="off" list="pf-groups"><datalist id="pf-groups">${groups.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
      ${groups.length ? `<div class="chips" style="margin:-8px 0 16px">${groups.map(x => `<button class="chip ${d.group === x ? 'on' : ''}" data-act="pf-group" data-k="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
      <div class="field"><span>Color</span><div class="swatches">${COLORS.map(c => `<button class="sw ${d.color === c ? 'on' : ''}" style="--c:${c}" data-act="pf-color" data-k="${c}" aria-label="Color"></button>`).join('')}</div></div>
      <div class="field"><span>Badge</span><div class="swatches">${EMOJI.map(e => `<button class="sw e ${d.emoji === e ? 'on' : ''}" data-act="pf-emoji" data-k="${e}">${e || '<span style="font-size:13px;font-weight:800">Aa</span>'}</button>`).join('')}</div></div>
      <button class="btn gold big block" data-act="pf-save">${s.id ? 'Save' : 'Add player'}</button>
      ${existing ? `<div class="row" style="margin-top:10px">${used ? `<button class="btn block grow" data-act="pf-archive">${existing.archived ? 'Restore player' : 'Archive player'}</button>` : `<button class="btn block grow danger" data-act="pf-delete">Delete player</button>`}</div>` : ''}`;
  } else if (s.type === 'board') {
    const g = cur();
    if (!g) return '';
    const tab = s.tab;
    body = `<div class="tabs">${[['standings', 'Standings'], ['scores', 'Scores'], ['stats', 'Stats']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="board" data-tab="${k}">${l}</button>`).join('')}</div>
      ${tab === 'standings' ? `<div class="stack">${standingRows(g)}</div>` : tab === 'scores' ? scoreboard(g, true) : gameStats(g)}
      <button class="btn block" data-act="close" style="margin-top:16px">Back to the table</button>`;
  } else if (s.type === 'menu') {
    const g = cur();
    body = `<h2 class="title" style="margin-bottom:14px">Game menu</h2><div class="stack">
      <button class="btn block" data-act="undo-round" ${g && g.rounds.length ? '' : 'disabled'}>Undo last round</button>
      <button class="btn block danger" data-act="abandon">Abandon this game</button>
      <button class="btn block ghost" data-act="close">Cancel</button></div>`;
  } else if (s.type === 'confirm') {
    body = `<h2 class="title" style="margin-bottom:6px">${esc(s.title)}</h2><p class="muted" style="margin-bottom:18px">${esc(s.msg)}</p>
      <div class="stack"><button class="btn block ${s.danger ? 'danger' : 'gold'}" data-act="confirm-yes">${esc(s.label)}</button><button class="btn block ghost" data-act="close">Cancel</button></div>`;
  }
  const k = s.type;
  const html = `<div class="backdrop ${k !== lastSheet ? 'enter' : ''}"><div class="sheet"><div class="grab"></div>${body}</div></div>`;
  return html;
}
function confirmSheet(title, msg, label, fn, danger = true) { ui.sheet = { type: 'confirm', title, msg, label, fn, danger }; render(); }

/* ============================================================
   Render
   ============================================================ */
function render() {
  const [name, arg] = route();
  const g = cur();
  let html = '', key = name + (arg || ''), full = false, navKey = null;
  if (name === 'game') {
    if (!g) { location.replace('#/'); return; }
    if (!g.ui) g.ui = { phase: restPhase(g) };
    html = viewGame(g); full = g.ui.phase !== 'final';
    key = 'game:' + g.ui.phase + ':' + g.rounds.length;
  } else if (name === 'players') { html = viewPlayers(); navKey = 'players'; }
  else if (name === 'player') { html = viewPlayer(arg); navKey = 'players'; }
  else if (name === 'new') html = viewNew();
  else if (name === 'history') { html = viewHistory(); navKey = 'history'; }
  else if (name === 'g') {
    const pg = db.games.find(x => x.id === arg && x.status === 'done');
    html = pg ? viewFinal(pg, false) : `<div class="head"><a class="icon-btn" href="#/history">‹</a></div><div class="empty"><b>Game not found</b></div>`;
    navKey = 'history';
  } else if (name === 'stats') { html = viewStats(); navKey = 'stats'; }
  else if (name === 'settings') html = viewSettings();
  else { html = viewHome(); navKey = 'home'; }

  const sheetKey = ui.sheet ? ui.sheet.type : '';
  const sheetScroll = app.querySelector('.sheet') ? app.querySelector('.sheet').scrollTop : 0;
  app.innerHTML = `<div class="view ${full ? 'full' : ''} ${key !== lastKey ? 'enter' : ''}">${html}</div>${navKey && !ui.sheet ? nav(navKey) : ''}${sheetHtml()}`;
  if (key !== lastKey) window.scrollTo(0, 0);
  if (sheetKey && sheetKey === lastSheet && app.querySelector('.sheet')) app.querySelector('.sheet').scrollTop = sheetScroll;
  lastKey = key; lastSheet = sheetKey;
  document.body.style.overflow = ui.sheet ? 'hidden' : '';

  if (name === 'game' && g && g.ui.phase === 'final' && ui.partied !== g.id) { ui.partied = g.id; confetti(); }
  if (!(name === 'game' && g && g.ui.phase === 'final')) party++;
  wake(name === 'game');
}

/* ============================================================
   Actions
   ============================================================ */
function startGame(ids, dealerId) {
  const g = { id: uid(), startedAt: Date.now(), finishedAt: null, playerIds: ids.slice(), firstDealer: Math.max(0, ids.indexOf(dealerId)), rounds: [], status: 'active', ui: { phase: 'table' } };
  db.games = db.games.filter(x => !(x.id === db.current && x.status !== 'done'));
  db.games.push(g); db.current = g.id; save(); ui.ng = null; ui.sheet = null;
  go('#/game');
}
function openEntry(g, id) {
  const order = entryOrder(g, g.ui.out);
  g.ui.phase = 'entry'; g.ui.idx = Math.max(0, order.indexOf(id));
  const v = g.ui.scores[order[g.ui.idx]];
  g.ui.expr = v == null ? '' : String(v);
}
function firstMissing(g) { return entryOrder(g, g.ui.out).find(x => g.ui.scores[x] == null); }

const A = {
  'new-game'() {
    const g = cur();
    const open = () => { ui.sheet = null; ui.ng = { sel: g ? g.playerIds.filter(id => !P(id).archived) : [], dealer: null }; go('#/new'); };
    if (g && g.status !== 'done' && g.rounds.length) confirmSheet('Start a different game?', `The game in progress (on ${wildName(g.rounds.length).toLowerCase()}) will be thrown away.`, 'Throw it away', open);
    else open();
  },
  resume() { go('#/game'); },
  'go-home'() { go('#/'); },
  close() { ui.sheet = null; render(); },
  'confirm-yes'() { const fn = ui.sheet.fn; ui.sheet = null; fn(); render(); },

  /* players */
  'add-player'() { ui.sheet = { type: 'player', id: null, draft: { name: '', group: '', color: COLORS[db.players.length % COLORS.length], emoji: '' } }; render(); focusName(); },
  'edit-player'(d) { const p = P(d.id); ui.sheet = { type: 'player', id: p.id, draft: { name: p.name, group: p.group || '', color: p.color, emoji: p.emoji || '' } }; render(); },
  'pf-color'(d) { ui.sheet.draft.color = d.k; render(); },
  'pf-emoji'(d) { ui.sheet.draft.emoji = d.k; render(); },
  'pf-group'(d) { ui.sheet.draft.group = ui.sheet.draft.group === d.k ? '' : d.k; render(); },
  'pf-save'() {
    const s = ui.sheet, d = s.draft, name = d.name.trim();
    if (!name) { const el = document.getElementById('pf-name'); el.focus(); el.style.borderColor = 'var(--bad)'; return; }
    const data = { name, group: d.group.trim(), color: d.color, emoji: d.emoji };
    if (s.id) Object.assign(P(s.id), data);
    else {
      const p = { id: uid(), createdAt: Date.now(), archived: false, ...data };
      db.players.push(p);
      if (route()[0] === 'new' && ui.ng) ui.ng.sel.push(p.id);
    }
    save(); ui.sheet = null; render();
  },
  'pf-archive'() { const p = P(ui.sheet.id); p.archived = !p.archived; save(); ui.sheet = null; render(); },
  'pf-delete'() { const id = ui.sheet.id; db.players = db.players.filter(p => p.id !== id); save(); ui.sheet = null; go('#/players'); },

  /* new game */
  'ng-toggle'(d) { const s = ui.ng.sel, i = s.indexOf(d.id); if (i >= 0) s.splice(i, 1); else if (s.length < 10) s.push(d.id); render(); },
  'ng-move'(d) { const s = ui.ng.sel, i = s.indexOf(d.id), j = i + Number(d.d); if (j < 0 || j >= s.length) return; [s[i], s[j]] = [s[j], s[i]]; render(); },
  'ng-dealer'(d) { ui.ng.dealer = d.id; render(); },
  'ng-start'() { if (ui.ng.sel.length >= 2) startGame(ui.ng.sel, ui.ng.dealer); },

  /* game flow */
  'went-out'() { const g = cur(); g.ui = { phase: 'who', scores: {}, editRound: null }; save(); render(); },
  'pick-out'(d) {
    const g = cur(), u = g.ui;
    if (u.out && u.out !== d.id) delete u.scores[d.id], delete u.scores[u.out];
    u.out = d.id; u.scores[d.id] = 0;
    const miss = firstMissing(g);
    if (miss) openEntry(g, miss); else u.phase = 'review';
    save(); render();
  },
  'back-who'() { const g = cur(); g.ui.phase = 'who'; save(); render(); },
  'review-back'() { const g = cur(), o = entryOrder(g, g.ui.out); openEntry(g, o[o.length - 1]); save(); render(); },
  'flow-cancel'() { const g = cur(); g.ui = { phase: restPhase(g) }; save(); render(); },
  key(d) {
    const g = cur(), u = g.ui, k = d.k; let e = u.expr || '';
    if (k === 'bk') e = e.slice(0, -1);
    else if (k === 'clr') e = '';
    else if (k === '+') { if (/\d$/.test(e)) e += '+'; }
    else if (k === 'q20' || k === 'q50') e = (e ? e.replace(/\+$/, '') + '+' : '') + k.slice(1);
    else { const last = e.split('+').pop(); if (last === '0') e = e.slice(0, -1) + k; else if (last.length < 3) e += k; }
    u.expr = e; save(); render();
  },
  'entry-next'() {
    const g = cur(), u = g.ui, order = entryOrder(g, u.out);
    if (!/\d/.test(u.expr || '')) return;
    u.scores[order[u.idx]] = exprVal(u.expr);
    const nxt = order.find((x, i) => i > u.idx && u.scores[x] == null) || firstMissing(g);
    if (nxt) openEntry(g, nxt); else u.phase = 'review';
    save(); render();
  },
  'entry-jump'(d) {
    const g = cur(), u = g.ui, order = entryOrder(g, u.out);
    if (u.phase === 'entry' && /\d/.test(u.expr || '')) u.scores[order[u.idx]] = exprVal(u.expr);
    openEntry(g, d.id); save(); render();
  },
  'save-round'() {
    const g = cur(), u = g.ui;
    if (firstMissing(g)) { openEntry(g, firstMissing(g)); save(); render(); return; }
    const scores = {}; g.playerIds.forEach(id => scores[id] = id === u.out ? 0 : u.scores[id]);
    const round = { out: u.out, scores, at: Date.now() };
    if (u.editRound != null) { round.at = g.rounds[u.editRound].at; g.rounds[u.editRound] = round; g.ui = { phase: g.status === 'done' ? 'final' : (u.fromRecap ? 'recap' : 'table') }; }
    else { g.rounds.push(round); g.ui = { phase: 'recap' }; }
    save(); render();
  },
  'next-round'() {
    const g = cur();
    if (g.rounds.length >= NR) { g.status = 'done'; g.finishedAt = Date.now(); g.ui = { phase: 'final' }; }
    else g.ui = { phase: 'table' };
    save(); render();
  },
  'edit-round'(d) {
    const g = cur(), i = Number(d.i), r = g.rounds[i];
    if (!r) return;
    g.ui = { phase: 'review', editRound: i, out: r.out, scores: { ...r.scores }, fromRecap: g.ui.phase === 'recap' };
    ui.sheet = null; save(); render();
  },
  board(d) { ui.sheet = { type: 'board', tab: d.tab }; render(); },
  menu() { ui.sheet = { type: 'menu' }; render(); },
  'undo-round'() {
    const g = cur();
    confirmSheet('Undo last round?', `The ${wildName(g.rounds.length - 1).toLowerCase()} round scores will be removed.`, 'Undo round', () => { g.rounds.pop(); g.ui = { phase: 'table' }; save(); });
  },
  abandon() {
    confirmSheet('Abandon this game?', 'It will not be saved to history or count toward stats.', 'Abandon game', () => { db.games = db.games.filter(x => x.id !== db.current); db.current = null; save(); go('#/'); });
  },
  rematch() {
    const g = cur(), n = g.playerIds.length;
    db.current = null;
    startGame(g.playerIds, g.playerIds[(g.firstDealer + 1) % n]);
  },
  'finish-home'() { db.current = null; save(); go('#/'); },
  'del-game'(d) {
    confirmSheet('Delete this game?', 'Its scores will be removed from everyone\'s stats.', 'Delete game', () => { db.games = db.games.filter(x => x.id !== d.id); if (db.current === d.id) db.current = null; save(); go('#/history'); });
  },

  /* stats + settings */
  sort(d) { ui.sort = d.k; render(); },
  group(d) { ui.group = d.k || null; render(); },
  export() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
    a.download = `crown-me-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  },
  wipe() { confirmSheet('Erase everything?', 'All players, games and stats on this device will be deleted. This cannot be undone.', 'Erase everything', () => { db = { v: 1, players: [], games: [], current: null, seeds: SEEDS.map(x => x.key) }; save(); go('#/'); }); }
};

function focusName() { const el = document.getElementById('pf-name'); if (el && matchMedia('(pointer:fine)').matches) el.focus(); }

document.addEventListener('click', e => {
  if (e.target.classList && e.target.classList.contains('backdrop')) { ui.sheet = null; render(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = A[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset, el); }
});
document.addEventListener('input', e => {
  if (!ui.sheet || ui.sheet.type !== 'player') return;
  if (e.target.id === 'pf-name') ui.sheet.draft.name = e.target.value;
  if (e.target.id === 'pf-group') ui.sheet.draft.group = e.target.value;
});
document.addEventListener('change', e => {
  if (e.target.id !== 'import' || !e.target.files[0]) return;
  const fr = new FileReader();
  fr.onload = () => {
    let d = null;
    try { d = JSON.parse(fr.result); } catch (err) { /* handled below */ }
    if (!validDb(d)) { confirmSheet('That file didn\'t work', 'It doesn\'t look like a Crown Me backup.', 'OK', () => {}, false); return; }
    confirmSheet('Restore this backup?', `It has ${d.players.length} players and ${d.games.length} games, and replaces what is on this device now.`, 'Replace my data', () => { db = d; applySeeds(); save(); go('#/'); });
  };
  fr.readAsText(e.target.files[0]);
});
document.addEventListener('keydown', e => {
  const g = cur();
  if (e.key === 'Enter' && ui.sheet && ui.sheet.type === 'player') { A['pf-save'](); return; }
  if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; render(); return; }
  if (ui.sheet || route()[0] !== 'game' || !g || g.ui.phase !== 'entry') return;
  if (/^\d$/.test(e.key) || e.key === '+') A.key({ k: e.key });
  else if (e.key === 'Backspace') A.key({ k: 'bk' });
  else if (e.key === 'Enter') A['entry-next']();
});
window.addEventListener('hashchange', () => { ui.sheet = null; render(); });

/* ---------- keep the screen awake at the table ---------- */
let lock = null, wantLock = false, party = 0;
async function wake(on) {
  wantLock = on;
  try {
    if (on && !lock && navigator.wakeLock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) { await lock.release(); lock = null; }
  } catch (e) { lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantLock) wake(true); });

/* ---------- confetti ---------- */
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.getElementById('confetti'), x = c.getContext('2d');
  const W = c.width = innerWidth, H = c.height = innerHeight;
  c.style.display = 'block';
  const bits = Array.from({ length: 160 }, () => ({ x: Math.random() * W, y: -20 - Math.random() * H * .6, w: 6 + Math.random() * 8, h: 8 + Math.random() * 10, vx: -1.5 + Math.random() * 3, vy: 2 + Math.random() * 4, r: Math.random() * 6, vr: -.2 + Math.random() * .4, c: COLORS[Math.floor(Math.random() * COLORS.length)] }));
  const t0 = performance.now(), mine = ++party;
  (function tick(t) {
    x.clearRect(0, 0, W, H);
    bits.forEach(b => { b.x += b.vx; b.y += b.vy; b.r += b.vr; x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.fillStyle = b.c; x.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); x.restore(); });
    if (t - t0 < 4500 && mine === party) requestAnimationFrame(tick); else { x.clearRect(0, 0, W, H); c.style.display = 'none'; }
  })(t0);
}

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

if (applySeeds()) save();
render();
})();
