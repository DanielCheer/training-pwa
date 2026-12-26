/* DJ Training: budget sheet web app (Money tab, Car card, receipts and gas fills).
   Bind this to the budget Google Sheet: Extensions > Apps Script, paste this file, then
   Project Settings > Script Properties > add KEY = <a long random string>, then
   Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
   Upgrading later: Deploy > Manage deployments > edit (pencil) > Version: New version, which KEEPS the /exec URL.

   The app server (serve.py) is the only caller; it holds the URL + KEY in private/budget.json. Nothing here
   names a sheet id, a person or an account: every block is found by its column-A LABEL (or, for the Gas Log
   settings, by its "Setting | Value" header) and every column by its HEADER TEXT, so moving rows around the
   sheet never breaks it. A label that can't be found is an error reply ({ok:false}) or an errors[] line, never a
   guessed number. Blank cells come back as null, never 0.

   GET  ?key=K&month=YYYY-MM          -> {ok, v:2, ...the month summary (summarize()), car: carSummary() | {ok:false, error}}
                                         A Gas Log problem only ever makes car {ok:false}; the budget still answers.
   POST {key, dryRun?, rows:[{tab:'Expenses', id, date, category, amount, notes, force?}
                           | {tab:'Gas Log',  id, date, total?, litres?, centsPerL?, odometer?, gaugeBefore?, filledTo?, notes?, force?}
                           | {tab:'Odometer', id, date, odometer, notes?, fillDate?}]}
        -> {ok, v:2, dryRun, results:[{id, state:'added'|'duplicate'|'manual-match'|'out-of-order', row?, lastDate?,
                                       cells? (dry run), filled?:'row N', fillSkip?:'no-row'|'has-odometer'|'ambiguous'}]}
   Rows are deduped by an Id column (added to the tab's header on the first real write). A row with no Id but the
   same date + amount (+ category on Expenses; + litres on the Gas Log when both have them; the odometer on the
   Odometer tab) is a row typed by hand: 'manual-match', skipped unless force. A Gas Log row dated before the
   tab's last row is 'out-of-order' even with force (km since last fill and L/100 km are positional formulas).
   A Gas Log row needs a total or litres; total 0 is written as 0 (a fill someone else paid for).
   The Odometer tab is created on the first real Odometer write. An Odometer row with fillDate also fills the
   odometer of that day's Gas Log row when exactly one such row has it blank.
   dryRun: every plan runs and the reply says what would be written; nothing is written (no Id header, no tab, no row).
   Every row is checked before anything is written: one bad row means no row is written.

   The pure functions (no SpreadsheetApp) are tested by the app's node harness (harness/sections/24-*.js). */

var SCRIPT_V = 2;   // the reply shape. 1 = budget only (v128); 2 = + car summary, Odometer tab, gauge fields, dryRun (v149)

var LABELS = {
  header: 'Category', total: 'Total spending', income: 'Income (take-home)', left: 'Left over',
  debtHeader: 'Debt', eatDays: 'Eat-out days per week', eatPerDay: 'Average spend per eat-out day ($)',
  eatWeekdays: 'Eat-out weekdays', eatOccasional: 'Occasional weekdays', eatCategory: 'Budget category'
};
var WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/* ---------- pure: values in, plain objects out ---------- */

function cellNum(v, errors, where) {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v).trim();
  if (/^#/.test(s)) { errors.push(where + ': ' + s); return null; }   // #REF!, #N/A, ...
  var n = Number(s.replace(/[$,\s]/g, ''));
  if (s !== '' && isFinite(n)) return n;
  errors.push(where + ': not a number (' + s + ')');
  return null;
}

function findRow(grid, label, from) {
  for (var r = from || 0; r < grid.length; r++) if (String(grid[r][0]).trim() === label) return r;
  throw new Error('Budget tab: no row labelled "' + label + '"');
}

function parseWeekdays(s, where) {
  var out = [];
  String(s || '').split(/[,\s]+/).forEach(function (t) {
    if (!t) return;
    var k = t.toLowerCase().slice(0, 3);
    if (WEEKDAYS.indexOf(k) < 0) throw new Error(where + ': "' + t + '" is not a weekday');
    if (out.indexOf(k) < 0) out.push(k);
  });
  return out;
}

/* budget: the Budget tab's values with every date cell already turned into 'YYYY-MM-DD' text.
   expenses: the Expenses tab's values (same date rule), header row first.
   expenseCategories: the Expenses Category dropdown list.  month: 'YYYY-MM'. */
function summarize(budget, expenses, expenseCategories, month) {
  var errors = [];
  var h = findRow(budget, LABELS.header);
  var col = -1;
  for (var c = 1; c < budget[h].length; c++) if (String(budget[h][c]).slice(0, 7) === month) { col = c; break; }
  if (col < 0) throw new Error('Budget tab: no month column for ' + month);
  var t = findRow(budget, LABELS.total, h + 1);
  var categories = [];
  for (var r = h + 1; r < t; r++) {
    var name = String(budget[r][0]).trim();
    if (!name) continue;
    categories.push({ name: name, budget: cellNum(budget[r][1], errors, name + ' budget'),
                      actual: cellNum(budget[r][col], errors, name + ' ' + month) });
  }
  var rowVal = function (label) { var i = findRow(budget, label); return cellNum(budget[i][col], errors, label); };
  var labelVal = function (label) { var i = findRow(budget, label); return budget[i][1]; };

  var eatCategory = String(labelVal(LABELS.eatCategory) || '').trim();
  var eatCat = categories.filter(function (x) { return x.name === eatCategory; })[0];
  if (!eatCat) throw new Error('Budget tab: "' + LABELS.eatCategory + '" names "' + eatCategory + '", which is not a category row');
  var eh = expenses[0].map(function (x) { return String(x).trim(); });
  var iDate = eh.indexOf('Date'), iCat = eh.indexOf('Category'), iAmt = eh.indexOf('Amount ($)');
  if (iDate < 0 || iCat < 0 || iAmt < 0) throw new Error('Expenses tab: needs Date, Category and "Amount ($)" headers');
  var entries = [];
  for (var e = 1; e < expenses.length; e++) {
    var row = expenses[e], d = String(row[iDate] || '');
    if (d.slice(0, 7) !== month || String(row[iCat]).trim() !== eatCategory) continue;
    var amt = cellNum(row[iAmt], errors, 'Expenses row ' + (e + 1));
    if (amt !== null) entries.push({ date: d.slice(0, 10), amount: amt });
  }

  var dh = findRow(budget, LABELS.debtHeader);
  var dhead = budget[dh].map(function (x) { return String(x).trim(); });
  var dcol = function (prefix) {
    for (var i = 0; i < dhead.length; i++) if (dhead[i].indexOf(prefix) === 0) return i;
    throw new Error('Debts table: no "' + prefix + '..." column');
  };
  var cBal = dcol('Balance'), cRate = dcol('Interest rate'), cMon = dcol('Minimum payment'), cMonths = dcol('Months to pay off');
  var debts = [];
  for (var d2 = dh + 1; d2 < budget.length && String(budget[d2][0]).trim(); d2++) {
    var dn = String(budget[d2][0]).trim(), mv = budget[d2][cMonths];
    debts.push({ name: dn, balance: cellNum(budget[d2][cBal], errors, dn + ' balance'),
                 rate: cellNum(budget[d2][cRate], errors, dn + ' rate'),
                 monthly: cellNum(budget[d2][cMon], errors, dn + ' payment'),
                 months: mv === '' || mv === null || mv === undefined ? null : String(mv) });
  }

  return {
    ok: true, v: SCRIPT_V, month: month,
    income: rowVal(LABELS.income), spent: cellNum(budget[t][col], errors, LABELS.total), leftOver: rowVal(LABELS.left),
    categories: categories,
    eatingOut: {
      category: eatCategory, budget: eatCat.budget, actual: eatCat.actual,
      daysPerWeek: cellNum(labelVal(LABELS.eatDays), errors, LABELS.eatDays),
      perDay: cellNum(labelVal(LABELS.eatPerDay), errors, LABELS.eatPerDay),
      days: parseWeekdays(labelVal(LABELS.eatWeekdays), LABELS.eatWeekdays),
      occasional: parseWeekdays(labelVal(LABELS.eatOccasional), LABELS.eatOccasional),
      entries: entries
    },
    debts: debts, expenseCategories: expenseCategories, errors: errors
  };
}

/* ---------- pure: the car (Gas Log, Odometer, Gas by Month) ---------- */

var POST_TABS = ['Expenses', 'Gas Log', 'Odometer'];   // also the order a POST writes them in
var ODO_HEAD = ['Date', 'Odometer (km)', 'Notes', 'Id'];
var GAS = { setting: 'Setting', value: 'Value', tank: 'Tank capacity (L)', avgL100: 'Avg L/100 km',
            oilInterval: 'Oil change interval (km)', oilLast: 'Last oil change (km)' };
var GAS_COLS = [['odometer', 'Odometer (km)'], ['centsPerL', 'Price (¢/L)'], ['gaugeBefore', 'Gauge before (0-1)'],
                ['filledTo', 'Filled to (0-1)'], ['litres', 'Litres'], ['total', 'Total $'],
                ['kmSince', 'km since last fill'], ['l100', 'L/100 km']];
var MONTH_COLS = [['fills', 'Fills'], ['litres', 'Litres'], ['spend', 'Spent'], ['km', 'km logged'], ['costPerKm', 'Cost per km']];
var RECENT_FILLS = 5;       // fills listed on the card
var L100_CHECK_TOL = 0.1;   // the sheet shows its average to 0.1 L/100 km: a bigger gap is its formula range gone stale
var AMOUNT_TOL = 0.005;     // dollars and litres carry at most 3 decimals: "the same amount" = within half a cent
var DATE_RX = /^\d{4}-\d{2}-\d{2}$/;

function headRow(values) { return (values[0] || []).map(function (x) { return String(x == null ? '' : x).trim(); }); }
function headIndex(head, name, tab) {
  var i = head.indexOf(name);
  if (i < 0) throw new Error(tab + ': no "' + name + '" column');
  return i;
}
function headPrefix(head, prefix, tab) {
  for (var i = 0; i < head.length; i++) if (head[i].indexOf(prefix) === 0) return i;
  throw new Error(tab + ': no "' + prefix + '..." column');
}
function numOrNull(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}
function near(a, b) { a = numOrNull(a); b = numOrNull(b); return a !== null && b !== null && Math.abs(a - b) <= AMOUNT_TOL; }
function roundTo(v, places) { var f = Math.pow(10, places); return Math.round(v * f) / f; }
function dayNum(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5; }
function shortDate(d) { return d.slice(5, 7) + '/' + d.slice(8, 10); }
function prevMonthOf(month) {
  var y = +month.slice(0, 4), m = +month.slice(5, 7) - 1;
  if (m === 0) { y--; m = 12; }
  return y + '-' + (m < 10 ? '0' : '') + m;
}
function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

/* The Gas Log's settings block: the header cell "Setting" with "Value" to its right (found by text, so the Id
   column moving it right changes nothing), then label/value pairs down those two columns. No block = {}. */
function settingsOf(gas) {
  var head = headRow(gas), c = -1;
  for (var i = 0; i + 1 < head.length; i++) if (head[i] === GAS.setting && head[i + 1] === GAS.value) { c = i; break; }
  var out = {};
  if (c < 0) return out;
  for (var r = 1; r < gas.length; r++) {
    var k = String(gas[r][c] == null ? '' : gas[r][c]).trim();
    if (k) out[k] = gas[r][c + 1];
  }
  return out;
}

/* Every Gas Log row with a date, in sheet order. Numbers through cellNum (blank -> null, #REF! -> null + error). */
function gasRows(gas, errors) {
  var head = headRow(gas), iDate = headIndex(head, 'Date', 'Gas Log'), iId = head.indexOf('Id'), ix = {};
  GAS_COLS.forEach(function (p) { ix[p[0]] = headIndex(head, p[1], 'Gas Log'); });
  var out = [];
  for (var r = 1; r < gas.length; r++) {
    var d = String(gas[r][iDate] == null ? '' : gas[r][iDate]).trim();
    if (!d) continue;
    if (!DATE_RX.test(d.slice(0, 10))) { errors.push('Gas Log row ' + (r + 1) + ': the date "' + d + '" is not a date'); continue; }
    var o = { row: r, date: d.slice(0, 10) };
    GAS_COLS.forEach(function (p) { o[p[0]] = cellNum(gas[r][ix[p[0]]], errors, 'Gas Log row ' + (r + 1) + ' ' + p[1]); });
    o.id = iId >= 0 ? (String(gas[r][iId] == null ? '' : gas[r][iId]).trim() || null) : null;
    out.push(o);
  }
  return out;
}

/* Odometer tab rows -> [{date, km, src:'reading'}]. */
function odoReadings(odo, errors) {
  var head = headRow(odo), iDate = headIndex(head, 'Date', 'Odometer'), iKm = headIndex(head, 'Odometer (km)', 'Odometer'), out = [];
  for (var r = 1; r < odo.length; r++) {
    var d = String(odo[r][iDate] == null ? '' : odo[r][iDate]).trim();
    if (!d) continue;
    if (!DATE_RX.test(d.slice(0, 10))) { errors.push('Odometer row ' + (r + 1) + ': the date "' + d + '" is not a date'); continue; }
    var km = cellNum(odo[r][iKm], errors, 'Odometer row ' + (r + 1));
    if (km !== null) out.push({ date: d.slice(0, 10), km: km, src: 'reading' });
  }
  return out;
}

/* Gas by Month's row for one month (column "Month" holds the first of the month), or null. */
function monthRow(byMonth, month) {
  var head = headRow(byMonth), iM = headIndex(head, 'Month', 'Gas by Month'), ix = {};
  MONTH_COLS.forEach(function (p) { ix[p[0]] = headPrefix(head, p[1], 'Gas by Month'); });
  for (var r = 1; r < byMonth.length; r++) {
    if (String(byMonth[r][iM] == null ? '' : byMonth[r][iM]).slice(0, 7) !== month) continue;
    var o = {}, errs = [];
    MONTH_COLS.forEach(function (p) { o[p[0]] = cellNum(byMonth[r][ix[p[0]]], errs, 'Gas by Month ' + month + ' ' + p[1]); });
    o._errors = errs;
    return o;
  }
  return null;
}

function isUnpaid(r) { return r.total === 0 && r.litres !== null && r.litres > 0; }
function fillOf(r) { return { date: r.date, total: r.total, litres: r.litres, centsPerL: r.centsPerL, odometer: r.odometer, filledTo: r.filledTo }; }

/* gas: the Gas Log's values (dates as 'YYYY-MM-DD'), header first. odo / byMonth: the Odometer and Gas by Month
   tabs' values, or null when the tab doesn't exist. month: 'YYYY-MM'. Pure: no clock, every number from a cell. */
function carSummary(gas, odo, byMonth, month) {
  var errors = [], rows = gasRows(gas, errors), set = settingsOf(gas), prev = prevMonthOf(month);
  if (!Object.keys(set).length) errors.push('Gas Log: no "' + GAS.setting + ' | ' + GAS.value + '" block');
  var setting = function (label) {
    if (!has(set, label)) { errors.push('Gas Log: no "' + label + '" setting'); return null; }
    return cellNum(set[label], errors, label);
  };
  var byDate = rows.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.row - b.row; });

  // month blocks: the numbers come from the Gas by Month tab (derive, don't duplicate); unpaid fills from the rows
  var block = function (m, required) {
    if (!byMonth) return null;
    var o;
    try { o = monthRow(byMonth, m); } catch (err) { if (required) errors.push(String(err.message || err)); return null; }
    if (!o) { if (required) errors.push('Gas by Month: no row for ' + m); return null; }
    o._errors.forEach(function (x) { errors.push(x); }); delete o._errors;
    o.unpaidFills = rows.filter(function (r) { return r.date.slice(0, 7) === m && isUnpaid(r); }).length;
    return o;
  };
  if (!byMonth) errors.push('no "Gas by Month" tab');
  var thisMonth = block(month, true), prevMonth = block(prev, false);

  var lit = 0, cost = 0;
  rows.forEach(function (r) {
    if (r.date.slice(0, 7) === month && r.litres !== null && r.litres > 0 && r.centsPerL !== null) { lit += r.litres; cost += r.litres * r.centsPerL; }
  });
  var avgCentsPerL = lit > 0 ? roundTo(cost / lit, 1) : null;

  // odometer readings: fills with an odometer + the Odometer tab
  var readings = rows.filter(function (r) { return r.odometer !== null; }).map(function (r) { return { date: r.date, km: r.odometer, src: 'fill' }; });
  if (odo) { try { readings = readings.concat(odoReadings(odo, errors)); } catch (err) { errors.push(String(err.message || err)); } }
  readings.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.km - b.km; });
  var odometer = readings.length ? readings[readings.length - 1] : null;
  var win = readings.filter(function (x) { var m = x.date.slice(0, 7); return m === month || m === prev; });
  var kmPerDay = null;
  if (win.length >= 2) {
    var days = dayNum(win[win.length - 1].date) - dayNum(win[0].date);
    if (days > 0) kmPerDay = roundTo((win[win.length - 1].km - win[0].km) / days, 1);
  }

  // fuel economy: total litres / total km over full-to-full stretches (never a mean of per-tank values)
  var last = null;
  rows.forEach(function (r) { if (r.l100 !== null) last = { value: r.l100, date: r.date }; });
  var fulls = rows.filter(function (r) { return r.filledTo === 1 && r.odometer !== null; });
  var check = null;
  if (fulls.length >= 2) {
    var a = fulls[0], b = fulls[fulls.length - 1], sum = 0;
    rows.forEach(function (r) {
      if (r.row <= a.row || r.row > b.row) return;
      if (r.litres !== null && r.litres > 0) sum += r.litres;
      else errors.push(shortDate(r.date) + ' has no litres: L/100 km is understated');
    });
    if (b.odometer > a.odometer) check = roundTo(sum / (b.odometer - a.odometer) * 100, 2);
    else errors.push('Gas Log: no km between the first and last full fill');
  }
  var avg = setting(GAS.avgL100);
  if (avg !== null && check !== null && Math.abs(avg - check) > L100_CHECK_TOL)
    errors.push('Avg L/100 km: sheet says ' + avg + ', rows give ' + check);

  // oil change: off when neither label exists; one of the two missing is a sheet problem
  var oil = null, hasI = has(set, GAS.oilInterval), hasL = has(set, GAS.oilLast);
  if (hasI && hasL) {
    var iv = cellNum(set[GAS.oilInterval], errors, GAS.oilInterval), at = cellNum(set[GAS.oilLast], errors, GAS.oilLast);
    if (iv === null || at === null) errors.push('Gas Log: an oil change setting is blank');
    else oil = { intervalKm: iv, lastAtKm: at, dueAtKm: at + iv, kmLeft: odometer ? at + iv - odometer.km : null };
  } else if (hasI || hasL) errors.push('Gas Log: no "' + (hasI ? GAS.oilLast : GAS.oilInterval) + '" setting, so no oil change reminder');

  var fullRows = byDate.filter(function (r) { return r.filledTo === 1; });
  var lf = fullRows.length ? fullRows[fullRows.length - 1] : null;
  return {
    ok: true, month: month,
    thisMonth: thisMonth, prevMonth: prevMonth, avgCentsPerL: avgCentsPerL,
    odometer: odometer, kmPerDay: kmPerDay, readings: readings,
    l100: { last: last, avg: avg, check: check, stretches: Math.max(0, fulls.length - 1) },
    tankL: setting(GAS.tank), oil: oil,
    lastFill: byDate.length ? fillOf(byDate[byDate.length - 1]) : null,
    lastFullFill: lf ? { date: lf.date, odometer: lf.odometer } : null,
    recent: byDate.slice(-RECENT_FILLS).reverse().map(function (r) { var f = fillOf(r); f.unpaid = isUnpaid(r); return f; }),
    errors: errors
  };
}

/* ---------- pure: writing rows ---------- */

/* Decide what to do with each incoming row. values: the tab's values (dates as 'YYYY-MM-DD'), header row
   first, Id column at idCol (0-based; it may not exist yet). Returns [{id, state, row?, lastDate?}] where row is
   the 0-based target row for 'added' (the first row whose column A is blank, after the last filled one) or the
   hand-typed twin for 'manual-match'. Order of the checks: duplicate (by Id) > manual-match (unless force) >
   out-of-order (Gas Log only, never forced) > added. */
function planAppend(tab, values, idCol, rows) {
  if (POST_TABS.indexOf(tab) < 0) throw new Error('unknown tab ' + tab);
  var head = headRow(values), iDate = headIndex(head, 'Date', tab), same;
  if (tab === 'Expenses') {
    var iAmt = headIndex(head, 'Amount ($)', tab), iCat = headIndex(head, 'Category', tab);
    same = function (v, x) { return near(v[iAmt], x.amount) && String(v[iCat]).trim() === x.category; };
  } else if (tab === 'Gas Log') {
    var iTot = headIndex(head, 'Total $ (receipt)', tab), iLit = headIndex(head, 'Litres (receipt)', tab);
    same = function (v, x) {   // two unpaid fills on one day both total 0: litres tell them apart when both have them
      if (!near(v[iTot], x.total)) return false;
      var a = numOrNull(v[iLit]), b = numOrNull(x.litres);
      return a === null || b === null || Math.abs(a - b) <= AMOUNT_TOL;
    };
  } else {
    var iKm = headIndex(head, 'Odometer (km)', tab);
    same = function (v, x) { return near(v[iKm], x.odometer); };
  }
  var ids = {}, last = 0;
  for (var r = 1; r < values.length; r++) {
    var id = String(values[r][idCol] == null ? '' : values[r][idCol]).trim();
    if (id) ids[id] = true;
    if (String(values[r][0] == null ? '' : values[r][0]).trim()) last = r;
  }
  var lastDate = last ? String(values[last][iDate]).slice(0, 10) : '';
  var next = last + 1, out = [];
  rows.forEach(function (x) {
    if (!x.id) throw new Error(tab + ': a row has no id');
    if (ids[x.id]) { out.push({ id: x.id, state: 'duplicate' }); return; }
    if (!x.force) {
      for (var r2 = 1; r2 < values.length; r2++) {
        var v = values[r2];
        if (String(v[idCol] == null ? '' : v[idCol]).trim()) continue;
        if (String(v[iDate]).slice(0, 10) !== x.date) continue;
        if (!same(v, x)) continue;
        out.push({ id: x.id, state: 'manual-match', row: r2 }); return;
      }
    }
    if (tab === 'Gas Log' && lastDate && x.date < lastDate) { out.push({ id: x.id, state: 'out-of-order', lastDate: lastDate }); return; }
    ids[x.id] = true;
    if (tab === 'Gas Log') lastDate = x.date;
    out.push({ id: x.id, state: 'added', row: next++ });
  });
  return out;
}

function optNum(x, k, tab) {
  if (x[k] == null) return false;
  if (typeof x[k] !== 'number' || !isFinite(x[k])) throw new Error(tab + ': row ' + x.id + ' ' + k + ' is not a number');
  return true;
}

/* Header text -> value for one incoming row. Only input columns; formula columns are left alone.
   Throws on a row that must not be written (no date, a non-number, a Gas Log row with neither total nor litres). */
function rowCells(tab, x) {
  if (!DATE_RX.test(String(x.date))) throw new Error(tab + ': row ' + x.id + ' has no YYYY-MM-DD date');
  if (tab === 'Expenses') return { 'Date': x.date, 'Category': x.category, 'Amount ($)': x.amount, 'Notes': x.notes || '' };
  if (tab === 'Gas Log') {
    var c = { 'Date': x.date, 'Notes': x.notes || '' };
    var cols = [['total', 'Total $ (receipt)'], ['litres', 'Litres (receipt)'], ['centsPerL', 'Price (¢/L)'],
                ['odometer', 'Odometer (km)'], ['gaugeBefore', 'Gauge before (0-1)'], ['filledTo', 'Filled to (0-1)']];
    cols.forEach(function (p) { if (optNum(x, p[0], tab)) c[p[1]] = x[p[0]]; });   // total 0 included: an unpaid fill
    if (x.total == null && x.litres == null) throw new Error('Gas Log: row ' + x.id + ' has neither a total nor litres');
    return c;
  }
  if (tab === 'Odometer') {
    if (!optNum(x, 'odometer', tab)) throw new Error('Odometer: row ' + x.id + ' has no odometer');
    return { 'Date': x.date, 'Odometer (km)': x.odometer, 'Notes': x.notes || '' };
  }
  throw new Error('unknown tab ' + tab);
}

/* An odometer reading DJ said was taken at a fill-up (fillDate): the Gas Log row to fill, 0-based, when exactly
   one row has that date and a blank odometer; else why not. */
function planOdometerFill(gasValues, fillDate) {
  var head = headRow(gasValues), iDate = headIndex(head, 'Date', 'Gas Log'), iKm = headIndex(head, 'Odometer (km)', 'Gas Log');
  var dated = [], blank = [];
  for (var r = 1; r < gasValues.length; r++) {
    if (String(gasValues[r][iDate]).slice(0, 10) !== fillDate) continue;
    dated.push(r);
    if (numOrNull(gasValues[r][iKm]) === null) blank.push(r);
  }
  if (!dated.length) return { skip: 'no-row' };
  if (blank.length === 1) return { row: blank[0] };
  return { skip: blank.length ? 'ambiguous' : 'has-odometer' };
}

/* The Id column: found by header; if missing, the first blank header cell after the last contiguous header
   (the Gas Log keeps a spacer column before its Settings block, which this takes). head: row 1 + one cell more. */
function findIdColumn(head) {
  var i = head.indexOf('Id');
  if (i >= 0) return { col: i, exists: true };
  var c = 0;
  while (c < head.length && head[c]) c++;
  return { col: c, exists: false };
}

/* body.rows -> {tab: [rows]}; an unknown tab throws before anything is read or written. */
function groupRows(rows) {
  var byTab = {};
  (rows || []).forEach(function (x) {
    if (!x || POST_TABS.indexOf(x.tab) < 0) throw new Error('unknown tab ' + (x && x.tab));
    (byTab[x.tab] = byTab[x.tab] || []).push(x);
  });
  return byTab;
}

/* ---------- Apps Script glue ---------- */

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function keyOk(k) {
  var want = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!want) throw new Error('Script Property KEY is not set');
  return typeof k === 'string' && k === want;
}
function datedValues(sheet, tz) {
  var r = sheet.getDataRange();
  return r.getValues().map(function (row) {
    return row.map(function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v; });
  });
}
function dropdownList(sheet) {
  var dv = sheet.getRange('B2').getDataValidation();
  if (!dv) throw new Error('Expenses: Category (B2) has no dropdown');
  var cv = dv.getCriteriaValues()[0], vals;
  if (cv && typeof cv.getValues === 'function') vals = cv.getValues().map(function (x) { return x[0]; });
  else vals = cv;
  return (vals || []).map(function (x) { return String(x).trim(); }).filter(String);
}
function mustSheet(ss, name) {
  var s = ss.getSheetByName(name);
  if (!s) throw new Error('no "' + name + '" tab');
  return s;
}

/* The car block of the GET reply. Never throws: a Gas Log problem must not break the budget summary. */
function carFromSheet(ss, tz, month) {
  try {
    var gas = ss.getSheetByName('Gas Log');
    if (!gas) return { ok: false, error: 'no "Gas Log" tab' };
    var odo = ss.getSheetByName('Odometer'), bm = ss.getSheetByName('Gas by Month');
    return carSummary(datedValues(gas, tz), odo ? datedValues(odo, tz) : null, bm ? datedValues(bm, tz) : null, month);
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

function doGet(e) {
  try {
    if (!keyOk(e.parameter.key)) return reply({ ok: false, v: SCRIPT_V, error: 'forbidden' });
    var ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone();
    var month = e.parameter.month || Utilities.formatDate(new Date(), tz, 'yyyy-MM');
    if (!/^\d{4}-\d{2}$/.test(month)) return reply({ ok: false, v: SCRIPT_V, error: 'bad month' });
    var exp = mustSheet(ss, 'Expenses');
    var out = summarize(datedValues(mustSheet(ss, 'Budget'), tz), datedValues(exp, tz), dropdownList(exp), month);
    out.car = carFromSheet(ss, tz, month);
    return reply(out);
  } catch (err) {
    return reply({ ok: false, v: SCRIPT_V, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse(e.postData.contents);
    if (!keyOk(body.key)) return reply({ ok: false, v: SCRIPT_V, error: 'forbidden' });
    var dry = body.dryRun === true;
    lock.waitLock(20000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone();
    var byTab = groupRows(body.rows);
    // 1. plan every tab and build every row's cells: a bad row anywhere throws here, before anything is written
    var jobs = POST_TABS.filter(function (t) { return byTab[t]; }).map(function (tab) {
      var sheet = ss.getSheetByName(tab);
      if (!sheet && tab !== 'Odometer') throw new Error('no "' + tab + '" tab');
      var values = sheet ? datedValues(sheet, tz) : [ODO_HEAD.slice()];   // the Odometer tab as it will be created
      var head = headRow(values), idc = findIdColumn(head.concat(['']));
      var rows = byTab[tab];
      return { tab: tab, sheet: sheet, head: head, idc: idc, rows: rows, cells: rows.map(function (x) { return rowCells(tab, x); }),
               plan: planAppend(tab, values, idc.col, rows) };
    });
    // 2. write (or, on a dry run, only report)
    var results = [];
    jobs.forEach(function (j) {
      if (!dry) {
        if (!j.sheet) j.sheet = ensureTab(ss, j.tab, ODO_HEAD);
        if (!j.idc.exists) j.sheet.getRange(1, j.idc.col + 1).setValue('Id');
      }
      j.plan.forEach(function (p, i) {
        var x = j.rows[i], res = { id: p.id, state: p.state };
        if (p.row != null) res.row = p.row + 1;
        if (p.lastDate) res.lastDate = p.lastDate;
        if (dry && p.state === 'added') res.cells = j.cells[i];
        results.push(res);
        if (p.state !== 'added') return;
        if (!dry) writeRow(j.sheet, j.head, j.idc.col, p.row + 1, j.cells[i], x.id, j.tab);
        if (j.tab === 'Odometer' && x.fillDate) {
          var gas = mustSheet(ss, 'Gas Log'), gv = datedValues(gas, tz), f = planOdometerFill(gv, String(x.fillDate));
          if (f.row == null) { res.fillSkip = f.skip; return; }
          res.filled = 'row ' + (f.row + 1);
          if (!dry) gas.getRange(f.row + 1, headIndex(headRow(gv), 'Odometer (km)', 'Gas Log') + 1).setValue(x.odometer);
        }
      });
    });
    return reply({ ok: true, v: SCRIPT_V, dryRun: dry, results: results });
  } catch (err) {
    return reply({ ok: false, v: SCRIPT_V, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

/* v185: text that a sheet would run as a formula (it starts with = + - @, or a tab / CR that some readers strip
   first) is written with a leading apostrophe, which Sheets keeps as "this is text" and does not show or return. A
   note typed on the phone, or a name an agent sent, can never become a formula in the budget sheet. */
function sheetText(v) {
  return typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

/* One planned row: the formulas above copied down (past the pre-filled rows), the input cells, then the Id. */
function writeRow(sheet, head, idCol, rowNo, cells, id, tab) {
  copyFormulasDown(sheet, rowNo, head.length);
  Object.keys(cells).forEach(function (h) {
    var c = headIndex(head, h, tab), v = cells[h];
    if (h === 'Date') { var d = String(v).split('-'); v = new Date(+d[0], +d[1] - 1, +d[2]); }
    sheet.getRange(rowNo, c + 1).setValue(sheetText(v));
  });
  sheet.getRange(rowNo, idCol + 1).setValue(sheetText(id));
}

/* A tab the script owns (the Odometer readings): created with a frozen header on its first real write. */
function ensureTab(ss, name, head) {
  var s = ss.insertSheet(name);
  s.getRange(1, 1, 1, head.length).setValues([head]);
  s.setFrozenRows(1);
  return s;
}

/* A target row past the pre-filled formula rows gets the row above's formulas (R1C1, so they shift). */
function copyFormulasDown(sheet, rowNo, width) {
  if (rowNo <= 2) return;
  var above = sheet.getRange(rowNo - 1, 1, 1, width).getFormulasR1C1()[0];
  var here = sheet.getRange(rowNo, 1, 1, width).getFormulasR1C1()[0];
  above.forEach(function (f, c) { if (f && !here[c]) sheet.getRange(rowNo, c + 1).setFormulaR1C1(f); });
}
