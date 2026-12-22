// BotArena UI — arena playback, replay, leaderboard, version comparison, developer page.
(function () {
  'use strict';
  var BA = window.BotArena;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function label(id) { var b = BA.botById(id); return b ? BA.botLabel(b) : id; }

  // ---- pickers -------------------------------------------------------------
  function fillPicker(id, selected) {
    var sel = $(id);
    sel.innerHTML = BA.BOTS.map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === selected ? ' selected' : '') + '>' +
        esc(BA.botLabel(b)) + '</option>';
    }).join('');
  }
  fillPicker('arena-a', 'taktik'); fillPicker('arena-b', 'marge');
  fillPicker('replay-a', 'taktik'); fillPicker('replay-b', 'marge');
  fillPicker('cmp-x', 'taktik'); fillPicker('cmp-y', 'taktik2');

  // ---- tabs ------------------------------------------------------------------
  function showTab(name) {
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    document.querySelectorAll('.tab').forEach(function (s) {
      s.classList.toggle('active', s.id === 'tab-' + name);
    });
  }
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () { showTab(b.dataset.tab); });
  });

  // ---- shared stage rendering -------------------------------------------------
  // pos: -1 = before first order; 0..59 = that order revealed (leg = pos/30).
  function flatOrders(log) {
    var out = [];
    log.legs.forEach(function (leg) { leg.orders.forEach(function (o) { out.push({ leg: leg, order: o }); }); });
    return out;
  }
  function runningTotals(log, pos) {
    var totals = {}; totals[log.botA] = 0; totals[log.botB] = 0;
    flatOrders(log).forEach(function (f, i) {
      if (i <= pos && f.order.winner) totals[f.order.winner] += f.order.profit;
    });
    return totals;
  }
  function stageHTML(log, pos) {
    var flat = flatOrders(log);
    var cur = pos >= 0 ? flat[pos] : null;
    var leg = cur ? cur.leg : log.legs[0];
    var totals = runningTotals(log, pos);
    var cards = [0, 1].map(function (seat) {
      var botId = leg.seats[seat];
      var bid = cur ? cur.order.bids[seat] : null;
      var note = cur ? cur.order.bidNotes[seat] : '';
      var cap = cur ? cur.order.capacityAfter[seat] : BA.START_CAPACITY;
      var isWinner = cur && cur.order.winnerSeat === seat;
      return '<div class="bot-card seat' + seat + (isWinner ? ' winner' : '') + '">' +
        '<div class="bot-name">' + esc(label(botId)) + '</div>' +
        '<div class="bot-sub">seat ' + seat + (seat === 0 ? ' · tie priority' : '') +
        (isWinner ? ' · 🏆 wins this order (+' + cur.order.profit + ')' : '') + '</div>' +
        (cur
          ? (bid === null ? '<div class="bid pass">PASS</div>'
                          : '<div class="bid">' + bid + '</div>')
          : '<div class="bid pass">ready</div>') +
        '<div class="bid-note">' + esc(note) + '</div>' +
        '<div class="cap-bar"><div class="cap-fill" style="width:' +
          Math.round(100 * cap / BA.START_CAPACITY) + '%"></div></div>' +
        '<div class="stat-row">' +
          '<div class="stat"><b>' + cap + '</b><span>capacity left</span></div>' +
          '<div class="stat"><b>' + totals[botId] + '</b><span>duel score</span></div>' +
        '</div></div>';
    });
    var mid = cur
      ? '<div class="order-card"><div class="lbl">Leg ' + (leg.leg + 1) + ' of 2 · order ' +
          (cur.order.index + 1) + ' of 30</div>' +
          '<div class="big">📦 ' + cur.order.size + ' units</div>' +
          '<div>ceiling <b>' + cur.order.ceiling + '</b> pts · cost <b>' + cur.order.cost + '</b> pts</div>' +
          '<div class="why">' + esc(cur.order.winner
            ? label(cur.order.winner) + ' wins — ' + cur.order.why
            : cur.order.why) + '</div></div>'
      : '<div class="order-card"><div class="lbl">Leg 1 of 2</div>' +
          '<div class="big">30 orders</div><div>Press ▶ Play or Step ⏭</div></div>';
    return '<div class="progress"><div style="width:' +
      Math.round(100 * (pos + 1) / 60) + '%"></div></div>' +
      '<div class="stage">' + cards[0] + mid + cards[1] + '</div>';
  }
  function tableHTML(log, pos, clickable) {
    var html = '<table><thead><tr><th>Leg · #</th><th>Size</th><th>Ceiling</th><th>Cost</th>' +
      '<th>Seat 0 bid</th><th>Seat 1 bid</th><th>Winner</th><th>Profit</th>' +
      '<th>Capacity after</th><th>Leg score</th><th style="text-align:left">Why</th></tr></thead><tbody>';
    var i = 0;
    log.legs.forEach(function (leg) {
      html += '<tr class="leg-head"><td colspan="11">Leg ' + (leg.leg + 1) + ' — seat 0: ' +
        esc(label(leg.seats[0])) + ' (tie priority) · seat 1: ' + esc(label(leg.seats[1])) +
        ' · leg score ' + leg.scores[0] + ' : ' + leg.scores[1] + '</td></tr>';
      leg.orders.forEach(function (o) {
        var cls = (i === pos ? 'current' : i > pos ? 'future' : '') + (clickable ? ' clickable' : '');
        html += '<tr class="' + cls + '" data-pos="' + i + '"><td>' + (leg.leg + 1) + ' · ' + (o.index + 1) + '</td>' +
          '<td>' + o.size + '</td><td>' + o.ceiling + '</td><td>' + o.cost + '</td>' +
          '<td>' + (o.bids[0] === null ? 'pass' : o.bids[0]) + '</td>' +
          '<td>' + (o.bids[1] === null ? 'pass' : o.bids[1]) + '</td>' +
          '<td>' + (o.winner ? esc(label(o.winner)) : '—') + '</td>' +
          '<td>' + (o.winner ? '+' + o.profit : '0') + '</td>' +
          '<td>' + o.capacityAfter[0] + ' / ' + o.capacityAfter[1] + '</td>' +
          '<td>' + o.scoreAfter[0] + ' : ' + o.scoreAfter[1] + '</td>' +
          '<td style="text-align:left">' + esc(o.why) + '</td></tr>';
        i++;
      });
    });
    return html + '</tbody></table>';
  }
  function meta(prefix, log, pos) {
    $(prefix + '-meta-seed').textContent = log.seed;
    $(prefix + '-meta-hash').textContent = log.hash;
    $(prefix + '-meta-pos').textContent = pos < 0
      ? 'before order 1 of 60'
      : 'leg ' + (Math.floor(pos / 30) + 1) + ' · order ' + (pos % 30 + 1) + ' of 30 (' + (pos + 1) + '/60)';
    var t = runningTotals(log, pos);
    $(prefix + '-meta-result').textContent = pos >= 59
      ? (log.winner ? '🏆 ' + label(log.winner) + ' wins the duel ' +
            log.totals[log.botA] + ' : ' + log.totals[log.botB]
          : 'Draw ' + log.totals[log.botA] + ' : ' + log.totals[log.botB])
      : 'running score ' + label(log.botA) + ' ' + t[log.botA] + ' : ' + t[log.botB] + ' ' + label(log.botB);
  }

  // ---- arena -------------------------------------------------------------------
  var arena = { log: null, pos: -1, timer: null };
  function arenaRender() {
    $('arena-stage').innerHTML = stageHTML(arena.log, arena.pos);
    $('arena-table').innerHTML = tableHTML(arena.log, arena.pos, false);
    meta('arena', arena.log, arena.pos);
    $('arena-back').disabled = arena.pos < 0;
    $('arena-step').disabled = arena.pos >= 59;
    $('arena-play').textContent = arena.timer ? '⏸ Pause' : (arena.pos >= 59 ? '↻ Replay' : '▶ Play');
    var cur = $('arena-table').querySelector('tr.current');
    if (cur && location.hash.indexOf('shot=') < 0) cur.scrollIntoView({ block: 'nearest' });
  }
  function arenaStop() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }
  function arenaNew(pos) {
    arenaStop();
    arena.log = BA.playDuel($('arena-seed').value.trim() || 'arena-42',
      $('arena-a').value, $('arena-b').value);
    arena.pos = (typeof pos === 'number') ? pos : -1;
    arenaRender();
  }
  $('arena-new').addEventListener('click', function () { arenaNew(); });
  $('arena-step').addEventListener('click', function () {
    arenaStop(); if (arena.pos < 59) arena.pos++; arenaRender();
  });
  $('arena-back').addEventListener('click', function () {
    arenaStop(); if (arena.pos > -1) arena.pos--; arenaRender();
  });
  $('arena-play').addEventListener('click', function () {
    if (arena.timer) { arenaStop(); arenaRender(); return; }
    if (arena.pos >= 59) arena.pos = -1;
    arena.timer = setInterval(function () {
      if (arena.pos >= 59) { arenaStop(); }
      else arena.pos++;
      arenaRender();
    }, Number($('arena-speed').value));
    arenaRender();
  });
  $('arena-speed').addEventListener('change', function () {
    if (arena.timer) { $('arena-play').click(); $('arena-play').click(); }
  });

  // ---- replay --------------------------------------------------------------------
  var replay = { log: null, pos: 0 };
  function replayRender() {
    $('replay-stage').innerHTML = stageHTML(replay.log, replay.pos);
    $('replay-table').innerHTML = tableHTML(replay.log, replay.pos, true);
    $('replay-slider').value = replay.pos;
    meta('replay', replay.log, replay.pos);
    $('replay-prev').disabled = replay.pos <= 0;
    $('replay-next').disabled = replay.pos >= 59;
    $('replay-table').querySelectorAll('tr.clickable').forEach(function (row) {
      row.addEventListener('click', function () { replay.pos = Number(row.dataset.pos); replayRender(); });
    });
    var cur = $('replay-table').querySelector('tr.current');
    if (cur && location.hash.indexOf('shot=') < 0) cur.scrollIntoView({ block: 'nearest' });
  }
  function replayOpen(log, pos) {
    replay.log = log || BA.playDuel($('replay-seed').value.trim() || 'arena-42',
      $('replay-a').value, $('replay-b').value);
    replay.pos = (typeof pos === 'number') ? pos : 0;
    replayRender();
  }
  $('replay-open').addEventListener('click', function () { replayOpen(); });
  $('replay-prev').addEventListener('click', function () { if (replay.pos > 0) replay.pos--; replayRender(); });
  $('replay-next').addEventListener('click', function () { if (replay.pos < 59) replay.pos++; replayRender(); });
  $('replay-slider').addEventListener('input', function () { replay.pos = Number(this.value); replayRender(); });

  // ---- leaderboard ------------------------------------------------------------------
  function runBoard() {
    var board = BA.leaderboard($('board-seed').value.trim() || 'league-1', Number($('board-per').value));
    var html = '<div class="card"><h3>League table — seed <code>' + esc(board.seed) + '</code>, ' +
      board.duelsPerPair + ' duels per pair (' + board.matches.length + ' duels)</h3>' +
      '<div class="table-wrap"><table><thead><tr><th>#</th><th style="text-align:left">Bot</th>' +
      '<th>Played</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League points</th><th>Avg score / duel</th></tr></thead><tbody>';
    board.rows.forEach(function (r, i) {
      html += '<tr><td>' + (i + 1) + '</td><td style="text-align:left"><b>' + esc(label(r.id)) + '</b></td>' +
        '<td>' + r.played + '</td><td>' + r.wins + '</td><td>' + r.draws + '</td><td>' + r.losses + '</td>' +
        '<td><b>' + r.points + '</b></td><td>' + r.avgScore.toFixed(1) + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    html += '<div class="card"><h3>All duels</h3><div class="table-wrap"><table><thead><tr>' +
      '<th style="text-align:left">Pairing</th><th style="text-align:left">Seed</th><th>Score</th>' +
      '<th style="text-align:left">Winner</th><th style="text-align:left">Log hash</th></tr></thead><tbody>';
    board.matches.forEach(function (m) {
      html += '<tr><td style="text-align:left">' + esc(label(m.a)) + ' vs ' + esc(label(m.b)) + '</td>' +
        '<td style="text-align:left"><code>' + esc(m.seed) + '</code></td>' +
        '<td>' + m.totals[m.a] + ' : ' + m.totals[m.b] + '</td>' +
        '<td style="text-align:left">' + (m.winner ? esc(label(m.winner)) : 'draw') + '</td>' +
        '<td style="text-align:left"><code>' + m.hash + '</code></td></tr>';
    });
    $('board-out').innerHTML = html + '</tbody></table></div></div>';
  }
  $('board-run').addEventListener('click', runBoard);

  // ---- version comparison --------------------------------------------------------------
  function runCompare() {
    var idX = $('cmp-x').value, idY = $('cmp-y').value;
    var opponents = BA.BOTS.map(function (b) { return b.id; })
      .filter(function (id) { return id !== idX && id !== idY; }).slice(0, 3);
    var cmp = BA.compareVersions($('cmp-seed').value.trim() || 'compare-7', idX, idY,
      opponents, Number($('cmp-count').value));
    var verdict = cmp.diff > 0 ? label(idY) + ' scores +' + cmp.diff + ' more than ' + label(idX)
      : cmp.diff < 0 ? label(idY) + ' scores ' + cmp.diff + ' less than ' + label(idX)
      : 'Identical totals';
    var html = '<div class="card"><div class="big-diff">' + esc(verdict) + '</div>' +
      '<p class="hint">Opponents: ' + opponents.map(label).join(', ') + ' · seeds ' +
      esc(cmp.seed) + '-0 … ' + esc(cmp.seed) + '-' + (cmp.seedCount - 1) + ' · ' +
      cmp.runs.length + ' duels each · wins X ' + cmp.winsX + ' / Y ' + cmp.winsY +
      ' · total score X <b>' + cmp.totalX + '</b> vs Y <b>' + cmp.totalY + '</b></p>' +
      '<div class="table-wrap"><table><thead><tr><th style="text-align:left">Opponent</th>' +
      '<th style="text-align:left">Seed</th><th>' + esc(label(idX)) + '</th><th>' + esc(label(idY)) + '</th>' +
      '<th>Diff (Y−X)</th><th>Result X</th><th>Result Y</th></tr></thead><tbody>';
    cmp.runs.forEach(function (r) {
      var d = r.scoreY - r.scoreX;
      html += '<tr><td style="text-align:left">' + esc(label(r.opponent)) + '</td>' +
        '<td style="text-align:left"><code>' + esc(r.seed) + '</code></td>' +
        '<td>' + r.scoreX + ' (opp ' + r.oppVsX + ')</td><td>' + r.scoreY + ' (opp ' + r.oppVsY + ')</td>' +
        '<td class="' + (d > 0 ? 'win' : d < 0 ? 'lose' : '') + '">' + (d > 0 ? '+' : '') + d + '</td>' +
        '<td>' + r.resultX + '</td><td>' + r.resultY + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    html += '<div class="card"><h3>Orders where the result changed (' + cmp.changed.length + ')</h3>' +
      '<div class="table-wrap"><table><thead><tr><th style="text-align:left">Opponent · seed</th>' +
      '<th>Leg · order</th><th>Size</th><th>Ceiling</th><th>Bid X</th><th>Bid Y</th>' +
      '<th>Opp bid (vs X / vs Y)</th><th>Won X?</th><th>Won Y?</th><th>Profit X</th><th>Profit Y</th></tr></thead><tbody>';
    cmp.changed.slice(0, 120).forEach(function (c) {
      html += '<tr><td style="text-align:left">' + esc(label(c.opponent)) + ' · <code>' + esc(c.seed) + '</code></td>' +
        '<td>' + c.leg + ' · ' + c.order + '</td><td>' + c.size + '</td><td>' + c.ceiling + '</td>' +
        '<td>' + (c.bidX === null ? 'pass' : c.bidX) + '</td><td>' + (c.bidY === null ? 'pass' : c.bidY) + '</td>' +
        '<td>' + (c.oppBidX === null ? 'pass' : c.oppBidX) + ' / ' + (c.oppBidY === null ? 'pass' : c.oppBidY) + '</td>' +
        '<td>' + (c.wonX ? 'yes' : 'no') + '</td><td>' + (c.wonY ? 'yes' : 'no') + '</td>' +
        '<td>' + c.profitX + '</td><td>' + c.profitY + '</td></tr>';
    });
    if (cmp.changed.length > 120) {
      html += '<tr><td colspan="11" style="text-align:left">… and ' + (cmp.changed.length - 120) + ' more changed orders</td></tr>';
    }
    $('cmp-out').innerHTML = html + '</tbody></table></div></div>';
  }
  $('cmp-run').addEventListener('click', runCompare);

  // ---- developer ------------------------------------------------------------------------
  $('dev-bots').innerHTML = '<div class="table-wrap"><table><thead><tr><th style="text-align:left">Bot</th>' +
    '<th style="text-align:left">Behaviour</th></tr></thead><tbody>' +
    BA.BOTS.map(function (b) {
      return '<tr><td style="text-align:left"><b>' + esc(BA.botLabel(b)) + '</b> <code>' + b.id + '</code></td>' +
        '<td style="text-align:left">' + esc(b.blurb) + '</td></tr>';
    }).join('') + '</tbody></table></div>';

  $('dev-export').addEventListener('click', function () {
    $('dev-json').value = JSON.stringify(arena.log, null, 2);
    $('dev-status').textContent = 'Exported arena duel · seed ' + arena.log.seed + ' · hash ' + arena.log.hash;
  });
  $('dev-download').addEventListener('click', function () {
    if (!$('dev-json').value) $('dev-export').click();
    var blob = new Blob([$('dev-json').value], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-duel-' + arena.log.seed + '-' + arena.log.hash + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  function importLog(text) {
    try {
      var log = JSON.parse(text);
      var check = BA.verifyLog(log);
      if (!check.ok) { $('dev-status').textContent = '✗ Import rejected: ' + check.error; return; }
      $('replay-seed').value = log.seed;
      if (BA.botById(log.botA)) $('replay-a').value = log.botA;
      if (BA.botById(log.botB)) $('replay-b').value = log.botB;
      replayOpen(log, 0);
      $('dev-status').textContent = '✓ Verified (hash ' + check.hash + ') — opened in Replay.';
      showTab('replay');
    } catch (e) {
      $('dev-status').textContent = '✗ Import failed: ' + e.message;
    }
  }
  $('dev-import').addEventListener('click', function () { importLog($('dev-json').value); });
  $('dev-file').addEventListener('change', function () {
    var file = this.files[0];
    if (!file) return;
    file.text().then(function (text) { $('dev-json').value = text; importLog(text); });
  });

  // ---- boot (+ screenshot presets via #shot=…) -------------------------------------------
  arenaNew();
  replayOpen(null, 11);
  runBoard();
  runCompare();
  var shot = (location.hash.match(/shot=([a-z]+)/) || [])[1];
  if (shot === 'arena') { arenaNew(16); showTab('arena'); }
  else if (shot === 'replay') { replayOpen(null, 41); showTab('replay'); }
  else if (shot === 'board') showTab('board');
  else if (shot === 'compare') showTab('compare');
  else if (shot === 'dev') showTab('dev');
})();
