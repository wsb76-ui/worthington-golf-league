import { PLAYOFF_FIRST } from './config.js';
import { html, lastName, money, placeWord, raw, toParText } from './format.js';
import { captainLabel, moneyLeaders, payoutWeeks, playoffBracket, playerBoard, teamStandings } from './scoring.js';
import { playedWeeks } from './home.js';
import { commit, state } from './state.js';
import { backBar } from './ui.js';

export function renderStandings() {
  const weeks = playedWeeks(state.weeks, state.league);
  const table = teamStandings(weeks);
  const sub = 'Through week ' + table.lastReg + ' · lower total wins';
  const teams = state.standingsView !== 'players';
  return html`
    ${backBar('Standings')}
    <div class="page">
      <p class="t-small mt4">${sub}</p>
      <div class="seg mt16">
        <button type="button" data-view="teams" class="${teams ? 'on' : ''}">Teams</button>
        <button type="button" data-view="players" class="${teams ? '' : 'on'}">Players</button>
      </div>
      ${teams ? raw(teamList(table, weeks)) : raw(playerList())}
    </div>`;
}

function teamList(table, weeks) {
  const roster = (state.league && state.league.players) || {};
  const me = roster[state.identity];
  const myTeam = me ? +me.team : 0;
  const rows = table.rows.map((r, i) => {
    const cap = captainLabel(roster, r.team);
    const cut = i === 4 ? '<div class="cutline">Playoff line</div>' : '';
    const wk = weekCell(r.last);
    return `${i === 4 ? cut : ''}<div class="trow ${r.team === myTeam ? 'me' : ''}">
      <div class="rk num">${r.rank}</div>
      <div class="grow">
        <div class="who">Team ${r.team}${r.team === myTeam ? ' <span class="pill sage you">You</span>' : ''}</div>
        ${cap ? `<div class="t-small">Capt. ${escName(lastName(cap))}</div>` : ''}
      </div>
      <div class="wk num${wk.short ? ' short' : ''}">${wk.text}${wk.short ? '⚠' : ''}</div>
      <div class="right">
        <div class="num total">${r.season.toLocaleString('en-US')}</div>
        <div class="t-small num">${r.gap ? '+' + r.gap.toLocaleString('en-US') : '—'}</div>
      </div>
    </div>`;
  }).join('');
  const bracket = playoffBracket(table, weeks);
  const head = `<div class="stand-head"><span></span><span class="t-label">Team</span><span class="t-label">Wk ${table.lastReg}</span><span class="t-label">Season</span></div>`;
  return `<div class="card flush mt16">${head}${rows}</div>
    <p class="foot">4 lowest nets count each week. ⚠ means that team was short a card.</p>
    ${bracket ? bracketHtml(bracket, table) : ''}
    ${seasonSkins()}
    ${leadersCard()}
    ${payoutCard()}`;
}

function weekCell(cell) {
  if (!cell || cell.score == null || Number.isNaN(+cell.score)) return { text: '—', short: false };
  return { text: String(cell.score), short: !!cell.penalty };
}

function seasonSkins() {
  const payouts = (state.league && state.league.weeklyPayouts) || {};
  const weeks = payoutWeeks(payouts);
  if (!weeks.length) return '';
  const body = weeks.map(week => {
    const payout = payouts[week];
    const rows = [];
    for (const skin of payout.skins || []) {
      rows.push(`<div class="trow"><div class="grow"><div class="who">${escName(skin.player)}</div><div class="t-small">Skin · hole ${escName(skin.hole)}</div></div><div class="num">${money(skin.amount)}</div></div>`);
    }
    if (payout.lowNet && payout.lowNet.player) {
      rows.push(`<div class="trow"><div class="grow"><div class="who">${escName(payout.lowNet.player)}</div><div class="t-small">Low net</div></div><div class="num">${money(payout.lowNet.amount)}</div></div>`);
    }
    return `<div class="t-label week-lab">Week ${week}</div>${rows.join('')}`;
  }).join('');
  return `<div class="card flush mt16"><div class="t-label pad-lab">Skins and low net</div>${body}</div>`;
}

function leadersCard() {
  const leaders = moneyLeaders((state.league && state.league.weeklyPayouts) || {});
  if (!leaders.length) return '';
  const medal = rank => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank));
  const rows = leaders.map(row => `<div class="trow"><div class="rk">${medal(row.rank)}</div><div class="grow who">${escName(row.name)}</div><div class="num">${money(row.amount)}</div></div>`).join('');
  return `<div class="card flush mt16"><div class="t-label pad-lab">Season money leaders</div>${rows}</div>`;
}

function escName(s) {
  return String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

function matchLine(m, weekLabel) {
  if (!m) return '';
  const side = (team, cell, win) => {
    const sc = cell ? (cell.penalty ? cell.score + ' (incl. +' + (cell.missing * 50) + ')' : String(cell.score)) : '—';
    return `<span class="${win ? 'win-name' : ''}">Team ${team}${cell ? ' ' + sc : ''}</span>`;
  };
  const result = m.winner
    ? `Team ${m.winner}${m.tie ? ' · higher seed' : ''}`
    : 'TBD';
  return `<div class="mini-match"><div>${side(m.a, m.sa, m.winner === m.a)} <span class="vs-dim">vs</span> ${side(m.b, m.sb, m.winner === m.b)}</div><div class="t-small">${weekLabel} · ${result}</div></div>`;
}

function bracketHtml(bracket) {
  return `<div class="card pad mt16">
    <div class="t-label">Playoffs</div>
    <p class="t-small mt4">Lower score wins · a tie goes to the higher seed</p>
    ${matchLine(bracket.semis[0], 'Semifinal')}
    ${matchLine(bracket.semis[1], 'Semifinal')}
    ${matchLine(bracket.final, 'Championship')}
    ${matchLine(bracket.third, '3rd place')}
    <p class="t-small mt8">A score with “incl. +50” is short a card. The main app marked that with !.</p>
  </div>`;
}

function payoutCard() {
  const p = (state.league && state.league.payouts) || {};
  if (p.pct1 == null && p.pct2 == null) return '';
  const rolls = Object.entries(p.rollover || {}).filter(([, v]) => String(v || '').trim());
  const teams = Object.entries(p.teamPayouts || {}).filter(([, v]) => v != null && String(v).trim());
  return `<div class="card pad mt16">
    <div class="t-label">Season payout</div>
    <p class="mt8">${p.pct1 || 0}% · ${p.pct2 || 0}% · ${p.pct3 || 0}%</p>
    <p class="t-small mt8">${rolls.length ? rolls.map(([n, v]) => escName(n) + ' rollover ' + escName(String(v))).join(' · ') : 'No rollover amounts posted.'}</p>
    <p class="t-small mt4">${teams.length ? teams.map(([n, v]) => 'Team ' + n + ' ' + v).join(' · ') : 'Team payouts aren’t posted yet.'}</p>
  </div>`;
}

function spark(series) {
  if (!series || series.length < 2) return '';
  const W = 96;
  const H = 44;
  const pad = 4;
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const span = (hi - lo) || 1;
  const pts = series.map((v, i) => {
    const x = pad + i * (W - pad * 2) / (series.length - 1);
    const y = pad + ((v - lo) / span) * (H - pad * 2);
    return x.toFixed(1) + ',' + y.toFixed(1);
  });
  const last = pts[pts.length - 1].split(',');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="96" height="44" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="#8DA586" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="#2E5739"/></svg>`;
}

function deltaMark(delta) {
  if (!delta) return '';
  const down = delta < 0;
  return `<span class="delta ${down ? 'good' : 'bad'}">${down ? '↓' : '↑'}${Math.abs(delta)}</span>`;
}

function playerList() {
  const rows = playerBoard(playedWeeks(state.weeks, state.league), (state.league && state.league.players) || {});
  const me = rows.find(r => r.name === state.identity);
  const mine = me ? `<div class="card pad hcp-card mt16">
      <div>
        <div class="t-label">Your handicap</div>
        <div class="row gap8 baseline mt4">
          <span class="serif hcp-num">${me.hcp}</span>
          ${me.delta ? `<span class="pill ${me.delta < 0 ? 'sage' : 'clay'}">${me.delta < 0 ? '↓' : '↑'} ${Math.abs(me.delta)} this season</span>` : ''}
        </div>
      </div>
      ${spark(me.series)}
    </div>` : `<button class="card pad hcp-card mt16 id-prompt" type="button" data-action="identity">
      <div><div class="t-label">Your handicap</div><div class="who mt4">Set your name</div></div>
    </button>`;
  const body = rows.map(r => `<div class="trow ${r.name === state.identity ? 'me' : ''}">
      <div class="rk num">${r.rank}</div>
      <div class="grow"><div class="who">${escName(r.name)}</div><div class="t-small">Team ${r.team}</div></div>
      <div class="hcp-col num">${r.hcp} ${deltaMark(r.delta)}</div>
      <div class="avg num">${r.avg.toFixed(1)}</div>
    </div>`).join('');
  return `${mine}
    <div class="row between head-row"><span class="t-label">Low net average</span><span class="row"><span class="t-label hcp-col">HCP</span><span class="t-label avg">Avg</span></span></div>
    <div class="card flush">${body || '<div class="empty">No rounds posted yet.</div>'}</div>`;
}

export function bindStandings(root) {
  root.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
    commit({ standingsView: b.dataset.view });
  }));
  const id = root.querySelector('[data-action=identity]');
  if (id) id.addEventListener('click', () => commit({ sheet: 'identity' }));
}

void placeWord;
void toParText;
void PLAYOFF_FIRST;
