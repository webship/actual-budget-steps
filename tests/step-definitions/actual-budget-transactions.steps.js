'use strict';

// The transactions of the open account: adding one ("Add New", a row of date, payee, notes, category, payment and
// deposit, then "Add"), a split transaction (the category "Split Transaction", one line per category), changing a
// field of one, categorising, marking one cleared, reconciling the account with the bank's balance ("Reconcile"),
// and importing a file of the bank ("Import": CSV, OFX, QFX or QIF).
//
// A transaction is named by its payee, as a person reads the list: the newest transaction with that payee (the
// list shows the newest first). The fields are named as the columns are: date, payee, notes, category, payment,
// deposit. The app's own test hooks name the cells (`data-testid` date, payee, notes, category, debit, credit,
// cleared) and the new-transaction row (`new-transaction`).

const path = require('path');
const fs = require('fs');
const { When, Then } = require('@cucumber/cucumber');
const h = require('./actual-budget-helpers');

const { friendly } = h;

const FIELDS = { date: 'date', payee: 'payee', notes: 'notes', category: 'category', payment: 'debit', deposit: 'credit' };
const ORDER = ['date', 'payee', 'notes', 'category', 'payment', 'deposit'];

/** The transactions of the open account, as the list shows them (split lines carry `child`). */
async function listed(world) {
  const table = world.page.getByTestId('transaction-table');
  try {
    await table.waitFor({ state: 'visible', timeout: h.waitFor(world) });
  } catch (err) {
    throw friendly({ message: 'No account is open.', cause: err, hint: 'Open one first: `When I open the account "…"`.' });
  }
  return table.getByTestId('row').evaluateAll((rows, fields) => rows.map((r, index) => {
    const out = { index };
    for (const [name, id] of Object.entries(fields)) {
      const cell = r.querySelector(`[data-testid=${id}]`);
      const input = cell && cell.querySelector('input');
      out[name] = ((input ? input.value : (cell ? cell.textContent : '')) || '').replace(/\s+/g, ' ').trim();
    }
    out.child = !out.date;
    const cleared = r.querySelector('[data-testid=cleared]');
    const svg = cleared && cleared.querySelector('svg');
    out.cleared = svg ? (svg.getAttribute('style') || '') : '';
    // A reconciled, locked transaction shows a padlock (a 20×20 drawing) instead of the round mark (24×24).
    const lock = svg && svg.querySelector('path');
    out.locked = Boolean(lock && /^M4 8V6/.test(lock.getAttribute('d') || ''));
    return out;
  }), FIELDS);
}

const shortly = (t) => ORDER.filter((f) => t[f]).map((f) => `${f} ${t[f]}`).join(', ');

/** The row of the newest transaction with a payee (not a split line); fails with the payees the list shows. */
async function transaction(world, payee) {
  const rows = await listed(world);
  const hit = rows.find((r) => !r.child && h.same(r.payee, payee));
  if (!hit) throw friendly({ message: `The account lists no transaction with the payee "${payee}".`, hint: `It lists ${h.listed([...new Set(rows.filter((r) => !r.child).map((r) => r.payee))])}.` });
  return { row: world.page.getByTestId('transaction-table').getByTestId('row').nth(hit.index), info: hit, rows };
}

/** Types a value into a cell of a transaction row, the way a person does (the payee and category pick from their list). */
async function fill(world, row, field, value) {
  const id = FIELDS[field];
  if (!id) throw friendly({ message: `A transaction has no field "${field}".`, hint: `The fields are ${h.listed(ORDER)}.` });
  const cell = row.getByTestId(id).first();
  await cell.click();
  const input = cell.locator('input').first();
  await h.typeInto(world, input, value);
}

/** The table of a step as { field: value } pairs (two columns: field | value). */
function pairs(table) {
  const out = {};
  for (const [k, v] of table.raw()) out[h.clean(k).toLowerCase()] = v;
  return out;
}

/** Adds the transaction(s) of the new-transaction row with "Add", then closes the row. */
async function addEntered(world) {
  const page = world.page;
  await h.press(page.getByTestId('add-button'));
  await page.getByTestId('new-transaction').getByTestId('row').first().waitFor({ state: 'visible' }).catch(() => {});
  const cancel = page.getByTestId('cancel-button');
  if (await cancel.count()) await h.press(cancel);
  await page.getByTestId('new-transaction').waitFor({ state: 'detached', timeout: h.waitFor(world) }).catch(() => {});
}

async function openNewRow(world) {
  await listed(world);
  await h.press(world.page.getByRole('button', { name: 'Add New' }));
  const row = world.page.getByTestId('new-transaction').getByTestId('row').first();
  await row.waitFor({ state: 'visible', timeout: h.waitFor(world) });
  return row;
}

/**
 * Adds a transaction to the open account ("Add New"): a table of fields and values (date, payee, notes, category,
 * payment, deposit). A new payee is made as it is typed; the date is today when none is given.
 *
 * Example #1: When I add a transaction:
 * Example #2: And I add a transaction:
 * Example #3: When we add a transaction:
 * Example #4: Given I add a transaction:
 * Example #5: Then we add a transaction:
 */
When(/^(?:I|we) add a transaction:$/, async function (table) {
  const data = pairs(table);
  const row = await openNewRow(this);
  for (const field of ORDER) if (data[field] !== undefined && data[field] !== '') await fill(this, row, field, data[field]);
  for (const field of Object.keys(data)) if (!ORDER.includes(field)) throw friendly({ message: `A transaction has no field "${field}".`, hint: `The fields are ${h.listed(ORDER)}.` });
  await addEntered(this);
  this.budgetTransaction = data.payee || null;
});

/**
 * Adds a split transaction to the open account: the first line of the table is the transaction (date, payee,
 * notes, payment or deposit), each next line a part of it with its category and amount. The parts must add up to
 * the transaction.
 *
 * Example #1: When I add a split transaction:
 * Example #2: And I add a split transaction:
 * Example #3: When we add a split transaction:
 * Example #4: Given I add a split transaction:
 * Example #5: Then we add a split transaction:
 */
When(/^(?:I|we) add a split transaction:$/, async function (table) {
  const page = this.page;
  const [first, ...parts] = table.hashes().map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [h.clean(k).toLowerCase(), v])));
  if (!first || parts.length < 2) throw friendly({ message: 'A split transaction needs the transaction and at least two parts.', hint: 'One line for the transaction (payee, payment), then one per part (category, payment).' });
  const row = await openNewRow(this);
  for (const field of ['date', 'payee', 'notes', 'payment', 'deposit']) if (first[field]) await fill(this, row, field, first[field]);
  await row.getByTestId('category').first().click();
  await h.press(page.getByTestId('split-transaction-button'));
  const lines = page.getByTestId('new-transaction').getByTestId('row');
  for (let i = 0; i < parts.length; i += 1) {
    if ((await lines.count()) < i + 2) await h.press(page.getByRole('button', { name: 'Add Split' }));
    const line = lines.nth(i + 1);
    for (const field of ['category', 'notes', 'payment', 'deposit']) if (parts[i][field]) await fill(this, line, field, parts[i][field]);
  }
  await addEntered(this);
  this.budgetTransaction = first.payee || null;
});

/**
 * Checks that the open account lists a transaction with these fields (a table of fields and values; the others may
 * be anything). Amounts are compared as numbers.
 *
 * Example #1: Then the account should list a transaction:
 * Example #2: And the account should list a transaction:
 * Example #3: Then the account should list a transaction:
 * Example #4: But the account should list a transaction:
 * Example #5: And the account should list a transaction:
 */
Then(/^the account should list a transaction:$/, async function (table) {
  const want = pairs(table);
  let rows = [];
  const deadline = Date.now() + 5000;
  const match = (r) => Object.entries(want).every(([f, v]) => (f === 'payment' || f === 'deposit' ? h.sameAmount(r[f], v) || (!r[f] && !h.cents(v)) : h.same(r[f], v)));
  do {
    rows = (await listed(this)).filter((r) => !r.child);
    if (rows.some(match)) return;
    await this.page.waitForTimeout(250);
  } while (Date.now() < deadline);
  throw friendly({ message: `The account lists no transaction with ${shortly(want)}.`, hint: `It lists:\n  ${rows.slice(0, 12).map(shortly).join('\n  ')}` });
});

/**
 * Checks that the open account lists no transaction with a payee.
 *
 * Example #1: Then the account should not list a transaction with the payee "Corner Grocer"
 * Example #2: And the account should not list a transaction with the payee "Walk Bakery"
 * Example #3: Then the account should not list a transaction with the payee "Gym"
 * Example #4: But the account should not list a transaction with the payee "Harbor Cafe"
 * Example #5: And the account should not list a transaction with the payee "Example Refund"
 */
Then(/^the account should not list a transaction with the payee "([^"]*)"$/, async function (payee) {
  const rows = (await listed(this)).filter((r) => !r.child && h.same(r.payee, payee));
  if (rows.length) throw friendly({ message: `The account lists ${rows.length} transaction(s) with the payee "${payee}".`, hint: `The first: ${shortly(rows[0])}.` });
});

/**
 * Changes a field of the newest transaction with a payee (date, payee, notes, category, payment or deposit): a click
 * on the cell, the new value typed, Tab to leave it.
 *
 * Example #1: When I change the notes of the transaction with the payee "Corner Grocer" to "Weekly shop and milk"
 * Example #2: And I change the payment of the transaction with the payee "Harbor Cafe" to "45.00"
 * Example #3: When we change the date of the transaction with the payee "City Transit" to "12/01/2026"
 * Example #4: When I change the payee of the transaction with the payee "Corner Shop" to "Corner Grocer"
 * Example #5: And we change the deposit of the transaction with the payee "Example Payroll" to "3,300.00"
 */
When(/^(?:I|we) change the (date|payee|notes|category|payment|deposit) of the transaction with the payee "([^"]*)" to "([^"]*)"$/, async function (field, payee, value) {
  const { row } = await transaction(this, payee);
  await fill(this, row, field, value);
  await this.page.keyboard.press('Escape');
  this.budgetTransaction = field === 'payee' ? value : payee;
});

/**
 * Categorises the newest transaction with a payee: picks a category in its category cell.
 *
 * Example #1: When I categorise the transaction with the payee "Corner Grocer" as "Groceries"
 * Example #2: And we categorise the transaction with the payee "Walk Florist" as "Hobbies"
 * Example #3: When I categorize the transaction with the payee "Example Refund" as "Income"
 * Example #4: When we categorize the transaction with the payee "Harbor Cafe" as "Dining Out"
 * Example #5: And I categorise the transaction with the payee "City Transit" as "Transport"
 */
When(/^(?:I|we) categori[sz]e the transaction with the payee "([^"]*)" as "([^"]*)"$/, async function (payee, category) {
  const { row } = await transaction(this, payee);
  await fill(this, row, 'category', category);
  await this.page.keyboard.press('Escape');
  this.budgetTransaction = payee;
});

/**
 * Checks the parts of the newest split transaction with a payee: a table of category and payment (or deposit),
 * one line per part, in the order the list shows them.
 *
 * Example #1: Then the transaction with the payee "Corner Grocer" should be split into:
 * Example #2: And the transaction with the payee "Market Stall" should be split into:
 * Example #3: Then the transaction with the payee "Example Payroll" should be split into:
 * Example #4: But the transaction with the payee "Harbor Cafe" should be split into:
 * Example #5: And the transaction with the payee "Department Store" should be split into:
 */
Then(/^the transaction with the payee "([^"]*)" should be split into:$/, async function (payee, table) {
  const want = table.hashes().map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [h.clean(k).toLowerCase(), v])));
  const { info, rows } = await transaction(this, payee);
  const parts = [];
  // An empty line the app keeps at the foot of a split (no category, nothing paid) is not a part.
  for (const r of rows.slice(info.index + 1)) { if (!r.child) break; if (!h.cents(r.payment) && !h.cents(r.deposit) && /^(Categori[sz]e)?$/i.test(r.category)) continue; parts.push(r); }
  if (!h.same(info.category, 'Split')) throw friendly({ message: `The transaction with the payee "${payee}" is not split (its category is "${info.category}").`, hint: 'A split transaction shows "Split" as its category and its parts below it.' });
  const ok = parts.length === want.length && want.every((w, i) => Object.entries(w).every(([f, v]) => (f === 'payment' || f === 'deposit' ? h.sameAmount(parts[i][f], v) : h.same(parts[i][f], v))));
  if (!ok) throw friendly({ message: `The transaction with the payee "${payee}" is split into ${parts.length} part(s) that are not the ones expected.`, hint: `Its parts: ${parts.map(shortly).join('; ') || '(none)'}.` });
});

/**
 * Marks the newest transaction with a payee as cleared, or not (the ✓ column): a click on its mark.
 *
 * Example #1: When I mark the transaction with the payee "Corner Grocer" as cleared
 * Example #2: And I mark the transaction with the payee "Harbor Cafe" as not cleared
 * Example #3: When we mark the transaction with the payee "City Transit" as cleared
 * Example #4: Given I mark the transaction with the payee "Example Payroll" as cleared
 * Example #5: Then we mark the transaction with the payee "Walk Bakery" as not cleared
 */
When(/^(?:I|we) mark the transaction with the payee "([^"]*)" as (cleared|not cleared)$/, async function (payee, state) {
  const { row, info } = await transaction(this, payee);
  const cleared = /noticeText/.test(info.cleared);
  if (cleared !== (state === 'cleared')) {
    await row.getByTestId('cleared').locator('[data-testid=cell-button]').first().click();
    await this.page.keyboard.press('Escape');
  }
});

/**
 * Checks whether the newest transaction with a payee is cleared (the green mark of the ✓ column), not cleared, or
 * reconciled (the lock of a locked reconciliation).
 *
 * Example #1: Then the transaction with the payee "Corner Grocer" should be cleared
 * Example #2: And the transaction with the payee "Harbor Cafe" should be not cleared
 * Example #3: Then the transaction with the payee "Walk Bakery" should be reconciled
 * Example #4: But the transaction with the payee "City Transit" should be not cleared
 * Example #5: And the transaction with the payee "Example Payroll" should be cleared
 */
Then(/^the transaction with the payee "([^"]*)" should be (cleared|not cleared|reconciled)$/, async function (payee, state) {
  let info;
  const deadline = Date.now() + 5000;
  const stateOf = (i) => (i.locked ? 'reconciled' : (/noticeText/.test(i.cleared) ? 'cleared' : 'not cleared'));
  do {
    ({ info } = await transaction(this, payee));
    if (stateOf(info) === state) return;
    await this.page.waitForTimeout(200);
  } while (Date.now() < deadline);
  throw friendly({ message: `The transaction with the payee "${payee}" is ${stateOf(info)}, not ${state}.`, hint: 'The ✓ column shows a green mark when cleared and a lock when reconciled and locked.' });
});

/**
 * Starts reconciling the open account with the balance the bank shows ("Reconcile"): the app compares it with the
 * account's cleared balance.
 *
 * Example #1: When I reconcile the account with a bank balance of "1,095.50"
 * Example #2: And we reconcile the account with a bank balance of "1000"
 * Example #3: When I reconcile the account with a bank balance of "2,400.00"
 * Example #4: Given I reconcile the account with a bank balance of "0.00"
 * Example #5: When we reconcile the account with a bank balance of "-350.00"
 */
When(/^(?:I|we) reconcile the account with a bank balance of "([^"]*)"$/, async function (amount) {
  const page = this.page;
  await listed(this);
  await h.press(page.getByRole('button', { name: 'Reconcile' }));
  const dialog = page.getByRole('dialog').filter({ hasText: 'reconcile with' }).last();
  await dialog.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  const box = dialog.getByRole('textbox').first();
  await box.fill(String(amount));
  await h.press(dialog.getByRole('button', { name: 'Reconcile' }));
  try {
    await page.getByRole('button', { name: /^(Lock transactions|Exit reconciliation)$/ }).first().waitFor({ state: 'visible', timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: 'The reconciliation did not start.', cause: err, hint: 'The "Reconcile" button sits beside the search box of the account.' });
  }
});

/** The text of the reconciliation bar. */
async function reconcileBar(world) {
  const button = world.page.getByRole('button', { name: /^(Lock transactions|Exit reconciliation)$/ }).first();
  if (!(await button.count())) return null;
  return h.clean(await button.evaluate((b) => { let el = b.parentElement; while (el && !/reconcil/i.test(el.textContent.replace(b.textContent, ''))) el = el.parentElement; return el ? el.textContent : ''; }));
}

/**
 * Checks the reconciliation: "all reconciled" (the cleared balance matches the bank's), or off by an amount (the
 * cleared balance needs that much to match).
 *
 * Example #1: Then the account should be all reconciled
 * Example #2: Then the reconciliation should be off by "-95.50"
 * Example #3: And the account should be all reconciled
 * Example #4: But the reconciliation should be off by "100.00"
 * Example #5: Then the reconciliation should be off by "4.50"
 */
Then(/^(?:the account should be all reconciled|the reconciliation should be off by "([^"]*)")$/, async function (amount) {
  const bar = await reconcileBar(this);
  if (bar === null) throw friendly({ message: 'The account is not being reconciled.', hint: 'Start with `When I reconcile the account with a bank balance of "…"`.' });
  if (amount == null) {
    if (!/All reconciled/i.test(bar)) throw friendly({ message: 'The account is not all reconciled.', hint: `The reconciliation says: ${bar}` });
    return;
  }
  const m = /needs\s+(\S+)\s+to match/i.exec(bar);
  if (!m) throw friendly({ message: `The reconciliation is not off by ${amount}.`, hint: `It says: ${bar}` });
  if (!h.sameAmount(m[1], amount)) throw friendly({ message: `The reconciliation is off by ${m[1]}, not ${amount}.`, hint: `It says: ${bar}` });
});

/**
 * Ends the reconciliation: "Lock transactions" when all is reconciled (the cleared transactions are locked), or
 * "Exit reconciliation" to leave it as it is.
 *
 * Example #1: When I lock the reconciled transactions
 * Example #2: When I exit the reconciliation
 * Example #3: And we lock the reconciled transactions
 * Example #4: And we exit the reconciliation
 * Example #5: Then I lock the reconciled transactions
 */
When(/^(?:I|we) (lock the reconciled transactions|exit the reconciliation)$/, async function (how) {
  const page = this.page;
  const name = how.startsWith('lock') ? 'Lock transactions' : 'Exit reconciliation';
  const button = page.getByRole('button', { name });
  if (!(await button.count())) throw friendly({ message: `The reconciliation offers no "${name}".`, hint: `It says: ${await reconcileBar(this) || '(the account is not being reconciled)'}` });
  await h.press(button);
  await button.waitFor({ state: 'detached', timeout: h.waitFor(this) });
});

/** A fixture file: as given, else in the working folder, else among this pack's fixtures. */
function fixture(file) {
  for (const p of [path.resolve(file), path.resolve(__dirname, '..', '..', file), path.resolve(__dirname, '..', 'fixtures', path.basename(file))]) {
    if (fs.existsSync(p)) return p;
  }
  throw friendly({ message: `There is no file "${file}".`, hint: `Give a path from the project's folder (tests/fixtures/…), or the name of one of this pack's fixtures (${fs.readdirSync(path.resolve(__dirname, '..', 'fixtures')).join(', ')}).` });
}

/**
 * Imports a file of the bank into the open account ("Import": CSV, OFX, QFX or QIF), with the import dialog's own
 * reading of it, and checks how many transactions it offered when a number is given.
 *
 * Example #1: When I import the file "tests/fixtures/bank-statement.csv" into the account
 * Example #2: And I import the file "tests/fixtures/bank-statement.ofx" into the account
 * Example #3: When we import 3 transactions from the file "tests/fixtures/bank-statement.csv" into the account
 * Example #4: When I import 2 transactions from the file "bank-statement.ofx" into the account
 * Example #5: Given we import the file "bank-statement.qif" into the account
 */
When(/^(?:I|we) import (?:(\d+) transactions? from )?the file "([^"]*)" into the account$/, async function (count, file) {
  const page = this.page;
  const p = fixture(file);
  await listed(this);
  const chooser = page.waitForEvent('filechooser', { timeout: h.waitFor(this) });
  await h.press(page.getByRole('button', { name: 'Import', exact: true }));
  await (await chooser).setFiles(p);
  const modal = page.getByTestId('import-transactions-modal');
  const go = modal.getByRole('button', { name: /^Import [1-9]\d* transactions?$/ });
  try {
    await go.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: `The import dialog offers no transaction from "${file}".`, cause: err, hint: `The dialog says: ${h.clean(await modal.innerText().catch(() => '')).slice(0, 300)}` });
  }
  const offered = Number(/\d+/.exec(await go.innerText())[0]);
  if (count != null && offered !== Number(count)) throw friendly({ message: `The import dialog offers ${offered} transaction(s) from "${file}", not ${count}.`, hint: 'It skips the lines it cannot read and, with "Merge with existing transactions", the ones already there.' });
  await h.press(go);
  await modal.waitFor({ state: 'detached', timeout: h.waitFor(this) });
});

/**
 * Checks the count of uncategorised transactions the top bar reports ("2 uncategorized transactions"), or that it
 * reports none.
 *
 * Example #1: Then the budget should report 2 uncategorized transactions
 * Example #2: And the budget should report 1 uncategorized transaction
 * Example #3: Then the budget should report no uncategorized transactions
 * Example #4: But the budget should report no uncategorized transactions
 * Example #5: Then the budget should report 4 uncategorized transactions
 */
Then(/^the budget should report (no|\d+) uncategori[sz]ed transactions?$/, async function (count) {
  await h.budgetOpen(this);
  const want = count === 'no' ? 0 : Number(count);
  let shown = 0;
  const deadline = Date.now() + 5000;
  do {
    const text = await this.page.getByText(/^\d+ uncategorized transactions?$/).first().innerText().catch(() => '');
    shown = text ? Number(/\d+/.exec(text)[0]) : 0;
    if (shown === want) return;
    await this.page.waitForTimeout(250);
  } while (Date.now() < deadline);
  throw friendly({ message: `The budget reports ${shown || 'no'} uncategorized transaction(s), not ${want || 'none'}.`, hint: 'The count shows at the top right when there are any.' });
});

module.exports = { listed, transaction };
