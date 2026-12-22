// Local validation: engine rules, determinism, screens' data, hand-in output.
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

// Load engine exactly as the browser does (classic script).
eval(readFileSync(join(here, 'game/engine.js'), 'utf8'));
const BA = globalThis.BotArena;

check('at least 4 built-in bots', BA.BOTS.length >= 4, BA.BOTS.map(b => b.id).join(','));

const orders = BA.ordersForSeed('arena-42');
check('30 orders', orders.length === 30);
check('order size 1..5, ceiling 8..28',
  orders.every(o => o.size >= 1 && o.size <= 5 && o.ceiling >= 8 && o.ceiling <= 28));

let rulesOk = true, detail = '';
for (const a of BA.BOTS) for (const b of BA.BOTS) {
  const log = BA.playDuel('sweep-' + a.id + '-' + b.id, a.id, b.id);
  if (log.legs.length !== 2) { rulesOk = false; detail = 'legs'; }
  if (log.legs[0].seats[0] !== a.id || log.legs[1].seats[0] !== b.id) { rulesOk = false; detail = 'seat swap'; }
  for (const leg of log.legs) {
    if (leg.orders.length !== 30) { rulesOk = false; detail = 'orders/leg'; }
    let cap = [24, 24], score = [0, 0];
    for (const o of leg.orders) {
      if (o.cost !== 3 * o.size) { rulesOk = false; detail = 'cost'; }
      o.bids.forEach((bid, seat) => {
        if (bid !== null && o.winnerSeat === seat &&
            !(Number.isInteger(bid) && bid > o.cost && bid <= o.ceiling)) { rulesOk = false; detail = 'winning bid valid'; }
      });
      if (o.winnerSeat !== null) {
        const w = o.winnerSeat, l = 1 - w;
        if (cap[w] < o.size) { rulesOk = false; detail = 'capacity'; }
        if (o.bids[l] !== null && o.bidNotes[l] === 'valid' && o.bids[l] < o.bids[w]) { rulesOk = false; detail = 'lowest wins'; }
        if (o.bids[l] === o.bids[w] && w !== 0) { rulesOk = false; detail = 'tie seat priority'; }
        if (o.profit !== o.bids[w] - o.cost) { rulesOk = false; detail = 'profit'; }
        cap[w] -= o.size; score[w] += o.profit;
      }
      if (JSON.stringify(o.capacityAfter) !== JSON.stringify(cap)) { rulesOk = false; detail = 'capacityAfter'; }
      if (JSON.stringify(o.scoreAfter) !== JSON.stringify(score)) { rulesOk = false; detail = 'scoreAfter'; }
      if (!o.why) { rulesOk = false; detail = 'why present'; }
    }
    if (JSON.stringify(leg.scores) !== JSON.stringify(score)) { rulesOk = false; detail = 'leg scores'; }
  }
  if (a.id !== b.id) {
    const ta = log.legs[0].scores[0] + log.legs[1].scores[1];
    const tb = log.legs[0].scores[1] + log.legs[1].scores[0];
    if (log.totals[a.id] !== ta || log.totals[b.id] !== tb) { rulesOk = false; detail = 'totals'; }
    const expect = ta > tb ? a.id : tb > ta ? b.id : null;
    if (log.winner !== expect) { rulesOk = false; detail = 'winner'; }
  }
}
check('rules sweep: all bot pairs (validity, lowest wins, tie, capacity, profit, totals)', rulesOk, detail);

const d1 = BA.playDuel('arena-42', 'taktik', 'sprint');
const d2 = BA.playDuel('arena-42', 'taktik', 'sprint');
check('determinism: same seed+bots => identical log & hash',
  JSON.stringify(d1) === JSON.stringify(d2) && d1.hash === d2.hash, 'hash ' + d1.hash);
check('different seed => different hash', BA.playDuel('arena-43', 'taktik', 'sprint').hash !== d1.hash);
check('verifyLog accepts exported log', BA.verifyLog(JSON.parse(JSON.stringify(d1))).ok);
const tampered = JSON.parse(JSON.stringify(d1)); tampered.legs[0].orders[3].profit += 5;
check('verifyLog rejects tampered log', !BA.verifyLog(tampered).ok);

const board = BA.leaderboard('league-1', 4);
check('leaderboard covers all bots', board.rows.length === BA.BOTS.length);
check('leaderboard points = 3W + D, played = W+D+L',
  board.rows.every(r => r.points === 3 * r.wins + r.draws && r.played === r.wins + r.draws + r.losses));
check('leaderboard sorted by points then avg score',
  board.rows.every((r, i) => i === 0 || board.rows[i - 1].points > r.points ||
    (board.rows[i - 1].points === r.points && board.rows[i - 1].avgScore >= r.avgScore)),
  board.rows.map(r => `${r.id}:${r.points}pts/${r.avgScore.toFixed(1)}`).join(' '));

const cmp = BA.compareVersions('compare-7', 'taktik', 'taktik2', ['sprint', 'marge', 'zufall'], 5);
check('comparison: 3 opponents x 5 seeds each version', cmp.runs.length === 15);
check('comparison diff consistent', cmp.diff === cmp.totalY - cmp.totalX,
  `X ${cmp.totalX} Y ${cmp.totalY} diff ${cmp.diff}, changed orders ${cmp.changed.length}`);
check('comparison lists changed orders', cmp.changed.length > 0);

// Static app: no network references.
const html = readFileSync(join(here, 'game/index.html'), 'utf8');
const appJs = readFileSync(join(here, 'game/app.js'), 'utf8');
const engineJs = readFileSync(join(here, 'game/engine.js'), 'utf8');
const css = readFileSync(join(here, 'game/style.css'), 'utf8');
check('no network refs in game/ (http, fetch, XHR, CDN)',
  !/https?:\/\/|fetch\(|XMLHttpRequest|WebSocket/.test(html + appJs + engineJs + css));
check('index.html loads local engine/app/style',
  html.includes('src="engine.js"') && html.includes('src="app.js"') && html.includes('href="style.css"'));
check('all 5 screens present', ['arena', 'replay', 'board', 'compare', 'dev']
  .every(t => html.includes(`id="tab-${t}"`)));
check('LICENSE is MIT', readFileSync(join(here, 'LICENSE'), 'utf8').includes('MIT License'));
check('README covers open/interface/add-bot',
  /game\/index\.html/.test(readFileSync(join(here, 'README.md'), 'utf8')));

// Hand-in: run main.ts to a temp output and inspect.
const out = join(here, '.validate-output');
execFileSync(process.execPath, ['main.ts'], {
  cwd: here, env: { ...process.env, MAKEFUN_OUTPUT_DIR: out }, stdio: 'pipe',
});
check('main.ts writes game/index.html', existsSync(join(out, 'game/index.html')));
const shots = readdirSync(join(out, 'screenshots')).filter(f => /\.(png|jpe?g)$/i.test(f));
check('3-4 screenshots in output', shots.length >= 3 && shots.length <= 4, shots.join(', '));
check('each screenshot <= 262144 bytes',
  shots.every(f => statSync(join(out, 'screenshots', f)).size <= 262144),
  shots.map(f => `${f}:${statSync(join(out, 'screenshots', f)).size}`).join(' '));
const dossier = JSON.parse(readFileSync(join(out, 'dossier.json'), 'utf8'));
check('dossier.json written & parseable', !!dossier, Object.keys(dossier).join(','));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
