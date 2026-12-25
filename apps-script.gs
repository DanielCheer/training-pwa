/* DJ Training — Google Sheet receiver for the workout + food logs.
   Paste this into Extensions > Apps Script on a Google Sheet, then deploy it as a Web App.
   See README.md "Google Sheet sync" section for the full step-by-step.

   IMPORTANT when upgrading: redeploy via Deploy > Manage deployments > edit (pencil) >
   Version: New version — that KEEPS the existing /exec URL. A brand-new deployment would
   mint a different URL than the one pasted into the phone.

   v6: warm-up sets — a "Kind" column after Drops ("work" / "warm-up", the phone's setKind; a row without
   `wu` is a working set). Existing tabs get the header added in place.
   v5: drop sets — a "Drops" column after Seconds ("42.5×6 + 35×4", in the set's unit; blank when none).
   v4: timed holds — a "Seconds" column at the END of the Workouts tab (existing tabs keep their columns;
   the header is added in place), and the Id column is found by its header text.
   v3: dedup by entry id. Both the phone ("End Day") and Claude (server-side export) can
   push the same rows — whichever arrives second gets skipped, so a row can never appear
   twice no matter the ordering or how stale either side's bookkeeping is. The sheet itself
   is the one place both writers converge, so it's the only race-free spot for this check.
   Old rows (pre-v3, blank Id) are left alone and never counted in the dedup set.
   v2: files workout/food rows into separate "Workouts"/"Food" tabs.
   v1 back-compat: a bare {rows:[...]} body is still accepted as workout rows. */

function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const data = JSON.parse(e.postData.contents);
  const now = new Date();
  let added = 0, skipped = 0;

  const workoutRows = data.workoutRows || data.rows || [];
  if (workoutRows.length) {
    const r = appendUnique(ss, "Workouts",
      ["Date", "Day", "Exercise", "Weight (lb)", "Sets", "Reps", "Synced At", "Id", "Seconds", "Drops", "Kind"],
      workoutRows, r => [r.date, r.day, r.exercise, r.weight, r.sets, r.reps, now, r.id || "", r.sec == null ? "" : r.sec, dropsCell(r), setKind(r)]);
    added += r.added; skipped += r.skipped;
  }

  const foodRows = data.foodRows || [];
  if (foodRows.length) {
    const r = appendUnique(ss, "Food",
      ["Date", "Food", "Calories", "Protein (g)", "Carb (g)", "Fat (g)", "Synced At", "Id"],
      foodRows, r => [r.date, r.n, r.kcal, r.p, r.c, r.f, now, r.id || ""]);
    added += r.added; skipped += r.skipped;
  }

  return ContentService.createTextOutput(JSON.stringify({ ok: true, added: added, skipped: skipped }))
    .setMimeType(ContentService.MimeType.JSON);
}

/* v5: the same text as the phone's CSV Drops cell (dropsCell, app/plan.js). */
function dropsCell(r) {
  return (Array.isArray(r.drops) ? r.drops : []).map(d => (d.weight == null ? "" : d.weight + "×") + d.reps).join(" + ");
}

/* v6: the same words as the phone's CSV Kind cell (setKind, app/plan.js): only wu === true is a warm-up. */
function setKind(r) {
  return r.wu === true ? "warm-up" : "work";
}

function appendUnique(ss, name, headers, rows, toRow) {
  const sheet = getOrCreateSheet(ss, name, headers);
  const idCol = ensureHeaders(sheet, headers);
  const seen = new Set();
  const last = sheet.getLastRow();
  if (last > 1) {
    sheet.getRange(2, idCol, last - 1, 1).getValues().forEach(v => {
      const id = String(v[0]).trim();
      if (id) seen.add(id);
    });
  }
  let added = 0, skipped = 0;
  rows.forEach(r => {
    if (r.id && seen.has(String(r.id))) { skipped++; return; }
    sheet.appendRow(toRow(r));
    if (r.id) seen.add(String(r.id));
    added++;
  });
  return { added: added, skipped: skipped };
}

/* Fills any blank header cell an older tab is missing (pre-v3 had no Id, pre-v4 no Seconds, pre-v5 no Drops, pre-v6 no Kind) and
   returns the Id column, found by its header text. Columns are positional, so a header is only ever
   added in its own position, never moved. */
function ensureHeaders(sheet, headers) {
  const width = Math.max(sheet.getLastColumn(), headers.length);
  const row = sheet.getRange(1, 1, 1, width).getValues()[0].map(v => String(v).trim());
  headers.forEach((h, i) => { if (!row[i]) { sheet.getRange(1, i + 1).setValue(h); row[i] = h; } });
  const idCol = row.indexOf("Id") + 1;
  if (!idCol) throw new Error(sheet.getName() + ": no Id header — dedup would be impossible");
  return idCol;
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  }
  return sheet;
}
