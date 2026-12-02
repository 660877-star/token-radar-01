// Token Radar's plain dashboard (radar-2). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail drawer with
// the model's own inputs and the protocol's farm plan. No network: every byte it shows is in
// data.js.
//
// The model lives here in full, in impliedOf and farmSteps, so the page recomputes a row from
// the snapshot figures and checks the number board.json carries: the screenshots and the code
// agree because they run the same arithmetic. window.__radarTest exposes both functions so the
// build can verify the page's plans match board.json row for row.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', wlOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  var MAX_TVL = Math.max.apply(null, DATA.rows.map(function (r) { return r.tvl_usd; }));

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The model, in one function: five factors, all from the snapshot's own figures. No protocol
  // name is special-cased. Mirrors lib/model.ts impliedValue exactly.
  function impliedOf(row, model) {
    var m = model || DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var size = Math.pow(m.size_reference_usd / (m.size_reference_usd + row.tvl_usd), m.size_exponent);
    var reach = 1 + m.reach_per_chain * Math.min((row.chains || []).length, m.reach_max_chains);
    var implied = Math.max(1, Math.round(row.tvl_usd * m.base_multiple * size * growthMult * maturity * reach));
    return { implied: implied, size: size, growthPct: growth, growthMult: growthMult, maturity: maturity, reach: reach, age: row.age_days === null || row.age_days === undefined ? null : row.age_days };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and
  // age decide the action, the capital, the hold and every cost and time. Mirrors lib/model.ts.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function gasFor(chain) {
    var c = (chain || '').toLowerCase();
    if (c.indexOf('ethereum') >= 0) return 'about $8 of gas';
    if (c.indexOf('solana') >= 0) return 'under $0.10 of gas';
    if (c.indexOf('base') >= 0 || c.indexOf('arbitrum') >= 0 || c.indexOf('optimism') >= 0 || c.indexOf('zksync') >= 0 || c.indexOf('scroll') >= 0) return 'about $0.20 of gas';
    if (c.indexOf('polygon') >= 0) return 'about $0.05 of gas';
    if (c.indexOf('bsc') >= 0 || c.indexOf('binance') >= 0) return 'about $0.30 of gas';
    if (c.indexOf('sui') >= 0 || c.indexOf('aptos') >= 0 || c.indexOf('hyperliquid') >= 0) return 'under $0.10 of gas';
    if (c.indexOf('bitcoin') >= 0) return 'about $2 of network fees';
    if (c.indexOf('avalanche') >= 0) return 'about $0.50 of gas';
    if (c.indexOf('monad') >= 0 || c.indexOf('bera') >= 0 || c.indexOf('flare') >= 0 || c.indexOf('stellar') >= 0) return 'under $0.20 of gas';
    return 'about $2 of gas';
  }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function playFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('risk curator') >= 0 || c.indexOf('curator') >= 0) return { open: 'Deposit $' + capital + ' of USDC into a ' + name + ' curated vault on ' + chain + ' and keep the shares.', recur: "Read the curator's allocation update each month and move the position only when it changes strategy." };
    if (c.indexOf('allocator') >= 0 || c.indexOf('capital allocator') >= 0) return { open: 'Deposit $' + capital + ' of USDC into a ' + name + ' allocation vault on ' + chain + ' and keep the shares.', recur: "Check the allocator's monthly report and add a small top-up when it opens a new strategy." };
    if (c.indexOf('uncollateralized lending') >= 0) return { open: 'Lend $' + capital + ' of USDC through ' + name + ' on ' + chain + ' and keep the loan open.', recur: "Check the borrower's repayment schedule each week and roll the loan only on the protocol's own page." };
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp manager') >= 0) return { open: 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.', recur: 'Borrow a small amount against the supply once, then repay it, so the position shows both sides.' };
    if (c.indexOf('cdp') >= 0) return { open: 'Lock $' + capital + ' of collateral in ' + name + ' on ' + chain + ' and mint a small amount of its stable asset.', recur: 'Check the collateral ratio each week and top it up before it nears liquidation.' };
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0) return { open: 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.', recur: 'Swap a small amount through the same pool each week so the wallet shows trading as well as liquidity.' };
    if (c.indexOf('leveraged farm') >= 0) return { open: 'Open a $' + capital + ' leveraged farming position on ' + name + ' on ' + chain + ' at low leverage and keep it open.', recur: "Check the position's health factor each week and add collateral before it gets close to liquidation." };
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return { open: 'Deposit $' + capital + ' of USDC into a ' + name + ' yield vault on ' + chain + ' and keep the shares.', recur: "Claim or compound the vault's yield once a week instead of letting it sit unclaimed." };
    if (c.indexOf('basis trading') >= 0) return { open: 'Deposit $' + capital + ' of USDC into the ' + name + ' basis vault on ' + chain + ' and keep the shares.', recur: "Read the vault's funding-rate note each week and hold through at least one full funding cycle." };
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('interest rate') >= 0) return { open: 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.', recur: 'Close and reopen the hedge once a week with a small size, keeping the margin deposited.' };
    if (c.indexOf('prediction') >= 0) return { open: 'Fund $' + capital + ' and place one market position on ' + name + '.', recur: 'Settle the position when its market resolves, then place one new position the next week.' };
    if (c.indexOf('rwa') >= 0) return { open: "Mint $" + capital + " of the protocol's yield-bearing asset on " + chain + ' and hold it.', recur: "Check the asset's yield accrual each week and keep the holding through a full payout cycle." };
    if (c.indexOf('stable') >= 0) return { open: 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.', recur: 'Hold the stable asset through a peg check each week and record the peg in the farm log.' };
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return { open: 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt.', recur: 'Restake the staking rewards once a week instead of withdrawing them.' };
    if (c.indexOf('insurance') >= 0) return { open: 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.', recur: 'Extend the cover before it lapses and file the policy number in the farm log.' };
    if (c.indexOf('chain') >= 0) return { open: 'Bridge $' + capital + ' of USDC to ' + chain + " and use it in the chain's flagship app through " + name + '.', recur: 'Make one real transaction on ' + chain + ' each week so the wallet stays active there.' };
    if (c.indexOf('farm') >= 0) return { open: 'Stake $' + capital + ' of liquidity in the ' + name + ' farm on ' + chain + ' and keep it staked.', recur: "Harvest the farm's rewards once a week and restake them in the same farm." };
    if (c.indexOf('payment') >= 0) return { open: 'Pay $' + capital + ' for a real purchase through ' + name + ' on ' + chain + ' and keep the receipt.', recur: 'Repeat one payment a month through the same rail so the wallet shows repeat use.' };
    if (c.indexOf('otc') >= 0) return { open: 'Place a $' + capital + ' order on the ' + name + ' OTC desk on ' + chain + ' and settle it.', recur: 'Place one small order a month and keep the settlement receipts in the farm log.' };
    if (c.indexOf('governance') >= 0) return { open: 'Deposit $' + capital + ' into ' + name + ' on ' + chain + ' and vote on its next proposal.', recur: 'Vote on every new proposal and keep a note of each vote in the farm log.' };
    if (c.indexOf('bridge') >= 0) return { open: 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.', recur: 'Bridge a small amount back once a month so the wallet shows both directions.' };
    return { open: 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.', recur: 'Make one qualifying action each week, such as a deposit, a swap or a vote.' };
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasFor(chain);
    var play = playFor(p, capital, chain);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 for the first transaction on ' + chain, time: '5 minutes' },
      { text: play.open, cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: play.recur, cost: gas, time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }
  window.__radarTest = { farmSteps: farmSteps, impliedOf: impliedOf, stepText: stepText };

  function isWatchlist(row) { return !!row.watchlist; }
  function whyLine(row) {
    if (row.rank === 1) return 'The board’s highest implied value.';
    if (row.tvl_usd === MAX_TVL) return 'The largest TVL of any pre-token protocol on the board.';
    if (row.change_7d !== null && row.change_7d >= 20) return 'Seven-day growth of ' + fmtPct(row.change_7d) + ' — among the fastest on the board.';
    if (row.age_days !== null && row.age_days >= 1095) return 'Running with no token for over three years — the longest runway on the board.';
    if (row.chains && row.chains.length >= 10) return 'Live on ' + row.chains.length + ' chains — among the widest reach on the board.';
    return 'Implied value follows from its TVL, growth and age with no token.';
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('wl') === '1') state.wlOnly = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.wlOnly) params.set('wl', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).some(function (c) { return c === state.chain; })) return false;
      if (state.wlOnly && !isWatchlist(r)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -Infinity : a.age_days; bv = b.age_days === null ? -Infinity : b.age_days; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'TOKEN RADAR · radar-2' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { html: 'The watchlist is the floor: every protocol with at least <b>$' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL</b> and no token on record. The early radar adds <b>' + DATA.early_size + ' pre-token protocols</b> below that floor — every one that passes the same rule, not a sample. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function topTen() {
    var top = DATA.rows.slice(0, 10);
    var max = top[0] ? top[0].implied_value_usd : 1;
    return el('section', { class: 'topten' },
      el('h2', { text: 'Top 10 by implied value' }),
      el('ol', null, top.map(function (r) {
        return el('li', { tabindex: '0', onclick: function () { openDetail(r.slug); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
          el('span', { class: 'tt-rank', text: '#' + r.rank }),
          el('span', { class: 'tt-name', text: r.name }),
          el('span', { class: 'tt-val', text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'tt-bar' }, el('i', { style: 'width:' + Math.max(4, Math.round((r.implied_value_usd / max) * 100)) + '%' }))
        );
      }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var chn = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chn.addEventListener('change', function () { state.chain = chn.value; writeHash(); render(); });
    var wl = el('label', { class: 'check' },
      el('input', { type: 'checkbox', checked: state.wlOnly ? 'checked' : null }),
      'Watchlist only'
    );
    wl.querySelector('input').addEventListener('change', function (e) { state.wlOnly = e.target.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chn),
      wl,
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ▼' : ' ▲' }) : null
      )
    );
  }

  function nameCell(r) {
    var badge = isWatchlist(r) ? el('span', { class: 'badge', text: 'WATCHLIST' }) : null;
    return el('td', null, el('div', { class: 'name' },
      el('div', null, el('b', { text: r.name }), badge),
      el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') : 'an unnamed chain') })
    ));
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.wlOnly = false; writeHash(); render(); } })
      ));
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num' + (r.rank <= 3 ? ' rank-top' : ''), text: String(r.rank) }),
        nameCell(r),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: String((r.chains || []).length) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            el('th', { scope: 'col', text: 'Chains' }),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x ' + m.base_multiple + ' x (1e9 / (1e9 + tvl_usd)) ^ ' + m.size_exponent + ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + ' + m.reach_per_chain + ' x min(chains, ' + m.reach_max_chains + ')) )'
      ),
      el('div', { class: 'factors' },
        el('div', { class: 'factor' }, el('b', { text: 'Base · 0.25× TVL' }), el('span', { text: 'The anchor: a token launch is valued at a quarter of the TVL it would carry.' })),
        el('div', { class: 'factor' }, el('b', { text: 'Size · 0.72–1.00' }), el('span', { text: 'A token’s FDV/TVL falls as TVL grows, so the biggest protocols are discounted most.' })),
        el('div', { class: 'factor' }, el('b', { text: 'Growth · 0.70–1.60' }), el('span', { text: 'Seven-day TVL change, clamped to −60%…+120%, moves the value by half its size.' })),
        el('div', { class: 'factor' }, el('b', { text: 'Maturity · 0.60–1.00' }), el('span', { text: 'Age since first listing, the record of how long it has run with no token; unknown age uses 365 days.' })),
        el('div', { class: 'factor' }, el('b', { text: 'Reach · 1.02–1.20' }), el('span', { text: 'One chain is the base; each extra chain up to ten adds 2% of distribution surface.' }))
      ),
      el('p', { class: 'sub', text: 'Rankable means the protocol passes the house’s watchlist rule as far as the snapshot shows it: no token on record, not a wrapped, staked or bridged product, not versioned, not an exchange’s product. The snapshot carries no parent-protocol field, so that part of the rule cannot be checked from it. The board says a protocol records no token, never that it has none.' })
    );
  }

  function foot() {
    return el('footer', { class: 'foot' },
      el('p', { text: 'Source: ' + DATA.source + '. Snapshot ' + DATA.as_of + '. Implied values are this entry’s own model, never make.fun’s, and never a prediction of whether or when a token is issued.' }),
      el('p', { text: 'Farming a protocol costs real money and a token is never guaranteed. Verify every step on the protocol’s own page, never pay to claim, and never share a seed phrase.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var calc = impliedOf(row);
    var steps = farmSteps(row);
    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (isWatchlist(row) ? ' · WATCHLIST' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Chains' }), el('b', { class: 'num', text: String((row.chains || []).length) })),
        el('div', null, el('span', { text: 'Base (TVL x 0.25)' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd * DATA.model.base_multiple) })),
        el('div', null, el('span', { text: 'Size multiplier' }), el('b', { class: 'num', text: calc.size.toFixed(4) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: calc.growthMult.toFixed(4) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: calc.maturity.toFixed(4) })),
        el('div', null, el('span', { text: 'Reach multiplier' }), el('b', { class: 'num', text: calc.reach.toFixed(4) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(calc.implied) + (calc.implied === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' }),
      el('div', { class: 'why' }, el('b', { text: 'Why it ranks here: ' }), el('span', { text: whyLine(row) }))
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      })),
      el('p', { class: 'note', text: 'Records no token — that is what the snapshot says, not that the protocol has none. A token is never guaranteed, and no step above pays to claim one.' })
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(topTen());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
