/* DJ Training: budget sheet web app (Money tab + receipts).
   Bind this to the budget Google Sheet: Extensions > Apps Script, paste this file, then
   Project Settings > Script Properties > add KEY = <a long random string>, then
   Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
   Upgrading later: Deploy > Manage deployments > edit (pencil) > Version: New version, which KEEPS the /exec URL.

   The app server (serve.py) is the only caller; it holds the URL + KEY in private/budget.json. Nothing here
   names a sheet id, a person or an account: every block is found by its column-A LABEL and every column by
   its HEADER TEXT, so moving rows around the sheet never breaks it. A label that can't be found is an error
   reply ({ok:false}), never a guessed number. Blank cells come back as null, never 0.

   GET  ?key=K&month=YYYY-MM          -> the month summary (see summarize()).
   POST {key, rows:[{tab:'Expenses', id, date, category, amount, notes, force?}
                  | {tab:'Gas Log',  id, date, total, litres?, centsPerL?, odometer?, notes?, force?}]}
                                       -> {ok, results:[{id, state:'added'|'duplicate'|'manual-match'}]}
   Rows are deduped by an Id column (added to the tab's header if missing). A row with no Id but the same
   date + amount (+ category on Expenses) is a row DJ typed by hand: 'manual-match', skipped unless force.

   The pure functions (no SpreadsheetApp) are tested by the app's node harness (harness/sections/24-*.js). */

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
    ok: true, v: 1, month: month,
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

/* Decide what to do with each incoming row. values: the tab's values (dates as 'YYYY-MM-DD'), header row
   first, Id column already present at idCol (0-based). Returns [{id, state, row}] where row is the 0-based
   target row for 'added' (the first row whose column A is blank, after the last filled one). */
function planAppend(tab, values, idCol, rows) {
  var head = values[0].map(function (x) { return String(x).trim(); });
  var iDate = head.indexOf('Date');
  var iAmt = tab === 'Gas Log' ? head.indexOf('Total $ (receipt)') : head.indexOf('Amount ($)');
  var iCat = head.indexOf('Category');
  if (iDate < 0 || iAmt < 0) throw new Error(tab + ': missing Date or amount header');
  var ids = {}, last = 0;
  for (var r = 1; r < values.length; r++) {
    var id = String(values[r][idCol] || '').trim();
    if (id) ids[id] = true;
    if (String(values[r][0] || '').trim()) last = r;
  }
  var next = last + 1, out = [];
  rows.forEach(function (x) {
    if (!x.id) throw new Error(tab + ': a row has no id');
    if (ids[x.id]) { out.push({ id: x.id, state: 'duplicate' }); return; }
    if (!x.force) {
      for (var r2 = 1; r2 < values.length; r2++) {
        var v = values[r2];
        if (String(v[idCol] || '').trim()) continue;
        if (String(v[iDate]).slice(0, 10) !== x.date) continue;
        if (Math.abs(Number(v[iAmt]) - Number(tab === 'Gas Log' ? x.total : x.amount)) > 0.005) continue;
        if (tab !== 'Gas Log' && String(v[iCat]).trim() !== x.category) continue;
        out.push({ id: x.id, state: 'manual-match', row: r2 }); return;
      }
    }
    ids[x.id] = true;
    out.push({ id: x.id, state: 'added', row: next++ });
  });
  return out;
}

/* Header text -> value for one incoming row. Only input columns; formula columns are left alone. */
function rowCells(tab, x) {
  if (tab === 'Expenses') return { 'Date': x.date, 'Category': x.category, 'Amount ($)': x.amount, 'Notes': x.notes || '' };
  if (tab === 'Gas Log') {
    var c = { 'Date': x.date, 'Total $ (receipt)': x.total, 'Notes': x.notes || '' };
    if (x.litres != null) c['Litres (receipt)'] = x.litres;
    if (x.centsPerL != null) c['Price (¢/L)'] = x.centsPerL;
    if (x.odometer != null) c['Odometer (km)'] = x.odometer;
    return c;
  }
  throw new Error('unknown tab ' + tab);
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

function doGet(e) {
  try {
    if (!keyOk(e.parameter.key)) return reply({ ok: false, error: 'forbidden' });
    var ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone();
    var month = e.parameter.month || Utilities.formatDate(new Date(), tz, 'yyyy-MM');
    if (!/^\d{4}-\d{2}$/.test(month)) return reply({ ok: false, error: 'bad month' });
    var exp = mustSheet(ss, 'Expenses');
    return reply(summarize(datedValues(mustSheet(ss, 'Budget'), tz), datedValues(exp, tz), dropdownList(exp), month));
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse(e.postData.contents);
    if (!keyOk(body.key)) return reply({ ok: false, error: 'forbidden' });
    lock.waitLock(20000);
    var ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone();
    var byTab = {};
    (body.rows || []).forEach(function (x) { (byTab[x.tab] = byTab[x.tab] || []).push(x); });
    var results = [];
    Object.keys(byTab).forEach(function (tab) {
      if (tab !== 'Expenses' && tab !== 'Gas Log') throw new Error('unknown tab ' + tab);
      var sheet = mustSheet(ss, tab);
      var idCol = ensureIdColumn(sheet);
      var values = datedValues(sheet, tz);
      var head = values[0].map(function (x) { return String(x).trim(); });
      var plan = planAppend(tab, values, idCol, byTab[tab]);
      plan.forEach(function (p, i) {
        results.push({ id: p.id, state: p.state });
        if (p.state !== 'added') return;
        var x = byTab[tab][i], rowNo = p.row + 1, cells = rowCells(tab, x);
        copyFormulasDown(sheet, rowNo, head.length);
        Object.keys(cells).forEach(function (h) {
          var c = head.indexOf(h);
          if (c < 0) throw new Error(tab + ': no "' + h + '" column');
          var v = cells[h];
          if (h === 'Date') { var d = String(v).split('-'); v = new Date(+d[0], +d[1] - 1, +d[2]); }
          sheet.getRange(rowNo, c + 1).setValue(v);
        });
        sheet.getRange(rowNo, idCol + 1).setValue(x.id);
      });
    });
    return reply({ ok: true, results: results });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

/* The Id column: found by header; if missing, written into the first blank header cell after the last
   contiguous header (the Gas Log keeps a spacer column before its Settings block, which this takes). */
function ensureIdColumn(sheet) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var head = sheet.getRange(1, 1, 1, width + 1).getValues()[0].map(function (v) { return String(v).trim(); });
  var i = head.indexOf('Id');
  if (i >= 0) return i;
  var c = 0;
  while (c < head.length && head[c]) c++;
  sheet.getRange(1, c + 1).setValue('Id');
  return c;
}

/* A target row past the pre-filled formula rows gets the row above's formulas (R1C1, so they shift). */
function copyFormulasDown(sheet, rowNo, width) {
  if (rowNo <= 2) return;
  var above = sheet.getRange(rowNo - 1, 1, 1, width).getFormulasR1C1()[0];
  var here = sheet.getRange(rowNo, 1, 1, width).getFormulasR1C1()[0];
  above.forEach(function (f, c) { if (f && !here[c]) sheet.getRange(rowNo, c + 1).setFormulaR1C1(f); });
}
