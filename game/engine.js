// BotArena engine — deterministic sealed-bid delivery duels.
// Classic script (no modules) so the app runs from file:// with no network.
// Also loadable in Node for tests: it attaches to globalThis.BotArena.
(function (global) {
  'use strict';

  var ORDERS_PER_LEG = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  // ---- deterministic hashing / PRNG -------------------------------------
  function hashString(str) {
    // FNV-1a 32-bit
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  function mulberry32(seedInt) {
    var a = seedInt >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function logHash(logWithoutHash) {
    // cyrb53 over canonical JSON -> 13 hex chars, shown short in the UI.
    var str = JSON.stringify(logWithoutHash);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return n.toString(16).padStart(13, '0');
  }

  // ---- order sequence ----------------------------------------------------
  function ordersForSeed(seed) {
    var rng = mulberry32(hashString('botarena-orders:' + String(seed)));
    var orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      orders.push({
        index: i,
        size: 1 + Math.floor(rng() * 5),        // 1..5 capacity units
        ceiling: 8 + Math.floor(rng() * 21),    // price ceiling 8..28 points
      });
    }
    return orders;
  }

  // ---- built-in bots ------------------------------------------------------
  // A bot is a function(state) -> integer bid | null (pass).
  // state: { seed, leg, orderIndex, ordersLeft, size, ceiling, cost,
  //          myCapacity, myScore, seat, random }  (random: deterministic 0..1)
  function clampBid(state, bid) {
    if (state.myCapacity < state.size) return null;
    if (state.ceiling <= state.cost) return null; // no profitable valid bid
    bid = Math.round(bid);
    if (bid <= state.cost) bid = state.cost + 1;
    if (bid > state.ceiling) bid = state.ceiling;
    return bid;
  }
  function fracBid(state, frac) {
    return clampBid(state, state.cost + Math.max(1, Math.round(frac * (state.ceiling - state.cost))));
  }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', version: 'v1',
      blurb: 'Bids low (cost + ~15% of the spread) to win volume, skipping orders too thin to be worth capacity.',
      bid: function (s) {
        if (s.ceiling - s.cost < 6) return null;
        return fracBid(s, 0.15);
      },
    },
    {
      id: 'marge', name: 'Marge', version: 'v1',
      blurb: 'Bids for margin: asks for ~72% of the available spread, passes thin orders.',
      bid: function (s) {
        if (s.ceiling - s.cost < 4) return null;
        return fracBid(s, 0.72);
      },
    },
    {
      id: 'taktik', name: 'Taktik', version: 'v1',
      blurb: 'Adapts to remaining capacity and orders left: cheap when capacity is plentiful, dear when scarce.',
      bid: function (s) { return taktikBid(s, 0.30, 0.85); },
    },
    {
      id: 'taktik2', name: 'Taktik', version: 'v2',
      blurb: 'Taktik tuned: asks more across the board, especially when capacity is scarce.',
      bid: function (s) { return taktikBid(s, 0.48, 0.92); },
    },
    {
      id: 'zufall', name: 'Zufall-fix', version: 'v1',
      blurb: 'Seeded pseudo-random bid inside the valid range; same seed, same bids.',
      bid: function (s) { return fracBid(s, 0.08 + 0.84 * s.random); },
    },
    {
      id: 'kalkuel', name: 'Kalkül', version: 'v1',
      blurb: 'Value-density bot: only chases orders whose ceiling per unit beats a threshold that rises as capacity falls.',
      bid: function (s) {
        var density = s.ceiling / s.size;
        var threshold = 4.2 + 3.4 * (1 - s.myCapacity / START_CAPACITY);
        if (density < threshold && s.ordersLeft > 4) return null;
        return fracBid(s, density > 7 ? 0.25 : 0.5);
      },
    },
  ];
  function taktikBid(s, lowFrac, highFrac) {
    if (s.myCapacity < s.size || s.ceiling <= s.cost) return null;
    // Expected future demand: ~3 units/order. scarcity 0 (plenty) .. 1 (tight).
    var demand = s.ordersLeft * 3;
    var scarcity = Math.min(1, Math.max(0, 1 - s.myCapacity / Math.max(1, demand)));
    // Late in the leg unused capacity is worthless: shade down.
    var lateShade = s.ordersLeft <= 5 ? (5 - s.ordersLeft) * 0.09 : 0;
    var frac = lowFrac + (highFrac - lowFrac) * scarcity - lateShade;
    if (scarcity > 0.82 && s.ceiling - s.cost < 5 && s.ordersLeft > 6) return null;
    return fracBid(s, Math.max(0.05, frac));
  }
  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }
  function botLabel(bot) { return bot.name + ' ' + bot.version; }

  // ---- one leg -------------------------------------------------------------
  function validateBid(raw, state) {
    if (raw === null || raw === undefined) return { bid: null, valid: false, reason: 'pass' };
    if (!Number.isInteger(raw)) return { bid: null, valid: false, reason: 'not an integer bid' };
    if (state.myCapacity < state.size) return { bid: raw, valid: false, reason: 'not enough capacity left' };
    if (raw <= state.cost) return { bid: raw, valid: false, reason: 'bid not above cost ' + state.cost };
    if (raw > state.ceiling) return { bid: raw, valid: false, reason: 'bid above ceiling ' + state.ceiling };
    return { bid: raw, valid: true, reason: 'valid' };
  }

  function playLeg(seed, orders, seatBots, legIndex) {
    // seatBots[0] holds tie priority this leg.
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var rows = [];
    orders.forEach(function (order, i) {
      var cost = COST_PER_UNIT * order.size;
      var bids = seatBots.map(function (bot, seat) {
        var state = {
          seed: String(seed), leg: legIndex, orderIndex: i,
          ordersLeft: ORDERS_PER_LEG - i,
          size: order.size, ceiling: order.ceiling, cost: cost,
          myCapacity: capacity[seat], myScore: score[seat], seat: seat,
          random: mulberry32(hashString('botarena-rng:' + seed + ':' + bot.id + ':' + legIndex + ':' + i))(),
        };
        var raw;
        try { raw = bot.bid(state); } catch (e) { raw = null; }
        return validateBid(raw, state);
      });
      var winnerSeat = null, why;
      var a = bids[0], b = bids[1];
      if (a.valid && b.valid) {
        if (a.bid < b.bid) { winnerSeat = 0; why = 'lower bid (' + a.bid + ' < ' + b.bid + ')'; }
        else if (b.bid < a.bid) { winnerSeat = 1; why = 'lower bid (' + b.bid + ' < ' + a.bid + ')'; }
        else { winnerSeat = 0; why = 'equal bids (' + a.bid + '), seat priority decides'; }
      } else if (a.valid) { winnerSeat = 0; why = 'only valid bid (opponent: ' + b.reason + ')'; }
      else if (b.valid) { winnerSeat = 1; why = 'only valid bid (opponent: ' + a.reason + ')'; }
      else why = 'no valid bid (' + a.reason + ' / ' + b.reason + ') — order unfilled';

      var profit = 0;
      if (winnerSeat !== null) {
        profit = bids[winnerSeat].bid - cost;
        capacity[winnerSeat] -= order.size;
        score[winnerSeat] += profit;
      }
      rows.push({
        index: i, size: order.size, ceiling: order.ceiling, cost: cost,
        bids: bids.map(function (x) { return x.bid; }),
        bidNotes: bids.map(function (x) { return x.reason; }),
        winnerSeat: winnerSeat,
        winner: winnerSeat === null ? null : seatBots[winnerSeat].id,
        profit: profit, why: why,
        capacityAfter: capacity.slice(), scoreAfter: score.slice(),
      });
    });
    return {
      leg: legIndex,
      seats: seatBots.map(function (b) { return b.id; }),
      orders: rows, scores: score.slice(), capacityLeft: capacity.slice(),
    };
  }

  // ---- a duel: same sequence twice, seats swapped --------------------------
  function playDuel(seed, botAId, botBId) {
    var botA = botById(botAId), botB = botById(botBId);
    if (!botA || !botB) throw new Error('unknown bot id');
    var orders = ordersForSeed(seed);
    var legs = [
      playLeg(seed, orders, [botA, botB], 0),
      playLeg(seed, orders, [botB, botA], 1),
    ];
    // Totals per bot (not per seat).
    var totals = {};
    totals[botAId] = legs[0].scores[0] + legs[1].scores[1];
    totals[botBId] = (totals[botBId] || 0) + legs[0].scores[1] + legs[1].scores[0];
    if (botAId === botBId) totals[botAId] = legs[0].scores[0] + legs[0].scores[1] + legs[1].scores[0] + legs[1].scores[1];
    var winner = null;
    if (botAId !== botBId) {
      if (totals[botAId] > totals[botBId]) winner = botAId;
      else if (totals[botBId] > totals[botAId]) winner = botBId;
    }
    var log = {
      app: 'BotArena', logVersion: 1, seed: String(seed),
      botA: botAId, botB: botBId,
      rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT },
      legs: legs, totals: totals, winner: winner,
    };
    log.hash = logHash(log);
    return log;
  }

  // ---- leaderboard: round-robin, each pair, both seat orders ---------------
  function leaderboard(seed, duelsPerPair) {
    var ids = BOTS.map(function (b) { return b.id; });
    var table = {};
    ids.forEach(function (id) { table[id] = { id: id, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 }; });
    var matches = [];
    for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) {
      for (var k = 0; k < duelsPerPair; k++) {
        // Each duel already plays both seat orders (two legs, seats swapped).
        var duel = playDuel(String(seed) + '-' + ids[i] + '-vs-' + ids[j] + '-' + k, ids[i], ids[j]);
        matches.push({ a: ids[i], b: ids[j], seed: duel.seed, totals: duel.totals, winner: duel.winner, hash: duel.hash });
        [ids[i], ids[j]].forEach(function (id) {
          var t = table[id];
          t.played++; t.scoreSum += duel.totals[id];
          if (duel.winner === null) { t.draws++; t.points += 1; }
          else if (duel.winner === id) { t.wins++; t.points += 3; }
          else t.losses++;
        });
      }
    }
    var rows = ids.map(function (id) {
      var t = table[id];
      t.avgScore = t.played ? t.scoreSum / t.played : 0;
      return t;
    }).sort(function (x, y) { return y.points - x.points || y.avgScore - x.avgScore || x.id.localeCompare(y.id); });
    return { seed: String(seed), duelsPerPair: duelsPerPair, rows: rows, matches: matches };
  }

  // ---- version comparison ---------------------------------------------------
  function compareVersions(seed, idX, idY, opponentIds, seedCount) {
    var runs = [], changed = [];
    var totalX = 0, totalY = 0, winsX = 0, winsY = 0, draws = 0;
    opponentIds.forEach(function (opp) {
      for (var k = 0; k < seedCount; k++) {
        var s = String(seed) + '-' + k;
        var dx = playDuel(s, idX, opp);
        var dy = playDuel(s, idY, opp);
        totalX += dx.totals[idX]; totalY += dy.totals[idY];
        if (dx.winner === idX) winsX++; else if (dx.winner === null) draws++;
        if (dy.winner === idY) winsY++;
        runs.push({
          opponent: opp, seed: s,
          scoreX: dx.totals[idX], scoreY: dy.totals[idY],
          oppVsX: dx.totals[opp], oppVsY: dy.totals[opp],
          resultX: dx.winner === null ? 'draw' : dx.winner === idX ? 'win' : 'loss',
          resultY: dy.winner === null ? 'draw' : dy.winner === idY ? 'win' : 'loss',
          hashX: dx.hash, hashY: dy.hash,
        });
        // Orders where the outcome for the versioned bot changed.
        for (var leg = 0; leg < 2; leg++) {
          for (var i = 0; i < ORDERS_PER_LEG; i++) {
            var ox = dx.legs[leg].orders[i], oy = dy.legs[leg].orders[i];
            var seatX = dx.legs[leg].seats.indexOf(idX), seatY = dy.legs[leg].seats.indexOf(idY);
            var wonX = ox.winner === idX, wonY = oy.winner === idY;
            var profitX = wonX ? ox.profit : 0, profitY = wonY ? oy.profit : 0;
            if (wonX !== wonY || profitX !== profitY || ox.bids[seatX] !== oy.bids[seatY]) {
              changed.push({
                opponent: opp, seed: s, leg: leg + 1, order: i + 1,
                size: ox.size, ceiling: ox.ceiling,
                bidX: ox.bids[seatX], bidY: oy.bids[seatY],
                oppBidX: ox.bids[1 - seatX], oppBidY: oy.bids[1 - seatY],
                wonX: wonX, wonY: wonY, profitX: profitX, profitY: profitY,
              });
            }
          }
        }
      }
    });
    return {
      seed: String(seed), idX: idX, idY: idY, opponents: opponentIds.slice(),
      seedCount: seedCount, runs: runs, changed: changed,
      totalX: totalX, totalY: totalY, diff: totalY - totalX,
      winsX: winsX, winsY: winsY, draws: draws,
    };
  }

  // ---- import validation ------------------------------------------------------
  function verifyLog(log) {
    if (!log || log.app !== 'BotArena' || !Array.isArray(log.legs) || log.legs.length !== 2) {
      return { ok: false, error: 'not a BotArena duel log (app/legs)' };
    }
    var copy = JSON.parse(JSON.stringify(log));
    var claimed = copy.hash; delete copy.hash;
    var recomputed = logHash(copy);
    if (claimed !== recomputed) return { ok: false, error: 'hash mismatch: log says ' + claimed + ', recomputed ' + recomputed };
    // Re-play from seed+bots and require byte-identical legs when bots are known.
    if (botById(log.botA) && botById(log.botB)) {
      var fresh = playDuel(log.seed, log.botA, log.botB);
      if (fresh.hash !== claimed) return { ok: false, error: 're-play from seed does not reproduce this log' };
    }
    return { ok: true, hash: claimed };
  }

  global.BotArena = {
    ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    BOTS: BOTS, botById: botById, botLabel: botLabel,
    ordersForSeed: ordersForSeed, playDuel: playDuel,
    leaderboard: leaderboard, compareVersions: compareVersions,
    verifyLog: verifyLog, logHash: logHash,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
