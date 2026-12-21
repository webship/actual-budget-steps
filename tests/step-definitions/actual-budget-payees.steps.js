'use strict';

// Payees, rules and schedules of the open budget: the payees list (Settings, "Payees"), renaming a payee and the
// rules a payee has; the rules list ("Rules": a rule's conditions and actions) and adding a rule in the rule dialog;
// the schedules list ("Schedules") and adding a schedule in the schedule dialog.
//
// The lists are the app's tables (`table`, its `row`s); a rule's line has its `conditions` and `actions`, a
// schedule's its `name`, `payee`, `account`, `date`, `status` and `amount`. The dialogs are the app's own
// (`edit-rule-modal`, `schedule-edit-modal`).

const { When, Then } = require('@cucumber/cucumber');
const h = require('./actual-budget-helpers');
const nav = require('./actual-budget-pages.steps');
const { eventually, ifShown, chooseOption, clickLocator } = require('webship-js/tests/step-definitions/webship');

const { failure, isTimeout, waitBudget } = h;

const esc = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The lines of the list of the page shown: their text, and the text of each cell by its test hook. */
async function tableRows(world) {
  const table = world.page.getByTestId('table').first();
  await table.waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  // The list fills in a moment after it shows; an empty list is a real state, and the caller says what it misses.
  await ifShown(table.getByTestId('row').first(), waitBudget(world, 'step'));
  await world.smartSettle();
  return table.getByTestId('row').evaluateAll((rows) => rows.map((r) => {
    const cells = {};
    for (const c of r.querySelectorAll('[data-testid]')) cells[c.dataset.testid] = c.innerText.replace(/\s+/g, ' ').trim();
    return { text: r.innerText.replace(/\s+/g, ' ').trim(), cells };
  }));
}

/** The payees of the payees list, by name. */
async function payees(world) {
  await nav.goTo(world, 'Payees');
  const rows = await tableRows(world);
  return rows.map((r) => ({ name: h.clean(r.text.replace(r.cells['rule-count'] || '', '')), rules: r.cells['rule-count'] || '' }));
}

/**
 * Checks the payees list of the budget (Settings, "Payees").
 *
 * Example #1: Then the payees list should show "Corner Grocer"
 * Example #2: And the payees list should not show "Corner Shop"
 * Example #3: Then the payees list should show "Maple Lettings"
 * Example #4: But the payees list should not show "Example Bakery"
 * Example #5: And the payees list should show "Transfer: Everyday Checking"
 */
Then(/^the payees list should (show|not show) "([^"]*)"$/, async function (how, name) {
  const all = await payees(this);
  const shown = all.some((p) => h.same(p.name, name));
  if ((how === 'show') !== shown) throw failure(this.page, `The payees list ${shown ? 'shows' : 'does not show'} "${name}".`, { found: `the payees ${h.listed(all.map((p) => p.name))}`, hint: 'A payee is made when a transaction names it.' });
});

/**
 * Renames a payee in the payees list (a click on its name, the new name, Enter). Every transaction of the payee
 * follows.
 *
 * Example #1: When I rename the payee "Corner Shop" to "Corner Grocer"
 * Example #2: And we rename the payee "Harbor Cafe" to "Harbour Cafe"
 * Example #3: When I rename the payee "Example Payroll" to "Example Employer"
 * Example #4: Given we rename the payee "Market Stall" to "Farmers Market"
 * Example #5: When I rename the payee "City Transit" to "City Buses"
 */
When(/^(?:I |we )*rename the payee "([^"]*)" to "([^"]*)"$/, async function (name, to) {
  const all = await payees(this);
  const i = all.findIndex((p) => h.same(p.name, name));
  if (i < 0) throw failure(this.page, `The payees list has no payee "${name}".`, { found: `the payees ${h.listed(all.map((p) => p.name))}`, hint: 'Use the name the payees list shows.' });
  const rows = this.page.getByTestId('table').getByTestId('row');
  const row = rows.nth(i);
  await h.press(this, row.getByText(all[i].name, { exact: true }).first(), name);
  await h.typeInto(this, row.locator('input').first(), to, 'Enter', { name: `the name of ${name}`, expect: false });
  try {
    await rows.filter({ has: this.page.getByText(to, { exact: true }) }).first().waitFor({ state: 'attached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(this.page, `The payee "${name}" was not renamed to "${to}".`, { hint: 'A name the list has already merges the two payees after a question.' });
  }
});

/**
 * Checks how many rules a payee has, as the payees list says ("1 associated rule", or "Create rule" for none).
 *
 * Example #1: Then the payee "City Transit" should have 1 rule
 * Example #2: And the payee "Corner Grocer" should have no rules
 * Example #3: Then the payee "Maple Lettings" should have 1 rule
 * Example #4: But the payee "Harbor Cafe" should have no rules
 * Example #5: And the payee "Fit Club" should have 2 rules
 */
Then(/^the payee "([^"]*)" should have (no|\d+) rules?$/, async function (name, count) {
  const want = count === 'no' ? 0 : Number(count);
  const all = await payees(this);
  const p = all.find((x) => h.same(x.name, name));
  if (!p) throw failure(this.page, `The payees list has no payee "${name}".`, { found: `the payees ${h.listed(all.map((x) => x.name))}`, hint: 'Use the name the payees list shows.' });
  const shown = /(\d+)/.test(p.rules) ? Number(/(\d+)/.exec(p.rules)[1]) : 0;
  if (shown !== want) throw failure(this.page, `The payee "${name}" has ${shown || 'no'} rule(s), not ${want || 'none'}.`, { found: `the payees list says "${p.rules}"`, hint: 'Add one with `When I add a rule setting the category to "…" when the payee is "…"`.' });
});

/** The rules of the rules list: { conditions, actions }. */
async function rules(world) {
  await nav.goTo(world, 'Rules');
  return (await tableRows(world)).map((r) => ({ conditions: h.clean(r.cells.conditions), actions: h.clean(r.cells.actions) }));
}

/** Picks an option of the app's popover select (a field or an operator of the rule dialog). */
async function pick(world, button, option) {
  await h.press(world, button, option);
  // The popover lists its choices as buttons, not options: chooseOption does not apply.
  const choice = world.page.locator('[data-popover]').getByRole('button', { name: option, exact: true });
  try {
    await choice.first().waitFor({ state: 'visible', timeout: waitBudget(world, 'lookup') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const offered = await world.page.locator('[data-popover]').getByRole('button').allInnerTexts().catch(() => []);
    throw failure(world.page, `The rule dialog offers no "${option}".`, { found: `the choices ${h.listed(offered)}`, hint: 'Use the dialog\'s own words, such as "payee", "notes", "category", "is", "contains".' });
  }
  await clickLocator(world.page, choice.first(), option, { world });
}

/**
 * Adds a rule (Rules, "Add new rule"): when a field of a transaction matches (one condition), set a field (one
 * action). Fields and operators are the dialog's own words ("payee", "notes", "category", "is", "contains").
 *
 * Example #1: When I add a rule setting the category to "Transport" when the payee is "City Transit"
 * Example #2: And I add a rule setting the category to "Groceries" when the payee contains "Grocer"
 * Example #3: When we add a rule setting the notes to "Travel pass" when the payee is "City Transit"
 * Example #4: When I add a rule setting the category to "Dining Out" when the notes contains "Lunch"
 * Example #5: Given we add a rule setting the category to "Utilities" when the payee is "Bright Power Co"
 */
When(/^(?:I |we )*add a rule setting the (\w+) to "([^"]*)" when the (\w+) (is|is not|contains|does not contain|matches|is one of) "([^"]*)"$/, async function (actionField, actionValue, field, op, value) {
  const page = this.page;
  await nav.goTo(this, 'Rules');
  await h.press(this, page.getByRole('button', { name: 'Add new rule' }), 'Add new rule');
  const modal = page.getByTestId('edit-rule-modal');
  await modal.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  const condition = modal.getByTestId('condition-list').getByTestId('editor-row').first();
  if (!h.same(await condition.getByTestId('field-select').getByRole('button').innerText(), field)) await pick(this, condition.getByTestId('field-select').getByRole('button'), field);
  if (!h.same(await condition.getByTestId('op-select').getByRole('button').innerText(), op)) await pick(this, condition.getByTestId('op-select').getByRole('button'), op);
  await h.typeInto(this, condition.getByRole('textbox').first(), value, 'Enter', { name: `the ${field} of the condition`, expect: false });
  const action = modal.getByTestId('action-list').getByTestId('editor-row').first();
  if (!h.same(await action.getByTestId('field-select').getByRole('button').innerText(), actionField)) await pick(this, action.getByTestId('field-select').getByRole('button'), actionField);
  await h.typeInto(this, action.getByRole('textbox').first(), actionValue, 'Enter', { name: `the ${actionField} of the action`, expect: false });
  await h.press(this, modal.getByRole('button', { name: 'Save' }), 'Save');
  try {
    await modal.waitFor({ state: 'detached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, 'The rule was not saved.', { found: `the dialog says "${h.excerpt(await modal.innerText().catch(() => ''), 300)}"`, hint: 'A value must be one the budget has (a payee, a category).' });
  }
});

/**
 * Checks that the rules list shows a rule: its conditions and its actions as the list words them ("payee is City
 * Transit", "set category to Transport"), each part found in the line.
 *
 * Example #1: Then the rules list should show a rule "payee is City Transit" that does "set category to Transport"
 * Example #2: And the rules list should show a rule "payee is Maple Lettings" that does "link schedule"
 * Example #3: Then the rules list should show a rule "notes contains Lunch" that does "set category to Dining Out"
 * Example #4: But the rules list should show a rule "payee contains Grocer" that does "set category to Groceries"
 * Example #5: And the rules list should show a rule "payee is Bright Power Co" that does "set category to Utilities"
 */
Then(/^the rules list should show a rule "([^"]*)" that does "([^"]*)"$/, async function (conditions, actions) {
  await nav.goTo(this, 'Rules');
  const rows = this.page.getByTestId('table').getByTestId('row');
  const rule = rows
    .filter({ has: this.page.getByTestId('conditions').filter({ hasText: new RegExp(esc(h.clean(conditions)), 'i') }) })
    .filter({ has: this.page.getByTestId('actions').filter({ hasText: new RegExp(esc(h.clean(actions)), 'i') }) });
  try {
    await rule.first().waitFor({ state: 'attached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const all = await rules(this);
    throw failure(this.page, `The rules list shows no rule "${conditions}" that does "${actions}".`, { found: `the rules ${h.listed(all.map((r) => `${r.conditions} → ${r.actions}`))}`, hint: 'Use the words the list shows, such as "payee is City Transit" and "set category to Transport".' });
  }
});

/** Types in a box of the schedule dialog and picks the option of its list (a new payee: its "Create payee" option). */
async function choose(world, input, value, name) {
  await chooseOption(world.page, input, value, {
    world, name, exact: false,
    hint: 'A payee is made when it is new ("Create payee"); an account must be one of the budget.',
  });
}

/**
 * Adds a schedule (Schedules, "Add new schedule"): its name, its payee, the amount paid and the account it is paid
 * from, repeating every month from today (the dialog's default).
 *
 * Example #1: When I add a schedule "Gym" paying "35.00" to "Fit Club" from the account "Everyday Checking"
 * Example #2: And we add a schedule "Phone" paying "20.00" to "Example Mobile" from the account "Travel Card"
 * Example #3: When I add a schedule "Rent" paying "1,200.00" to "Maple Lettings" from the account "Everyday Checking"
 * Example #4: Given we add a schedule "Insurance" paying "48.10" to "Example Insurer" from the account "Everyday Checking"
 * Example #5: When I add a schedule "Streaming" paying "9.99" to "Example Films" from the account "Travel Card"
 */
When(/^(?:I |we )*add a schedule "([^"]*)" paying "([^"]*)" to "([^"]*)" from the account "([^"]*)"$/, async function (name, amount, payee, accountName) {
  const page = this.page;
  await nav.goTo(this, 'Schedules');
  await h.press(this, page.getByRole('button', { name: 'Add new schedule' }), 'Add new schedule');
  const modal = page.getByTestId('schedule-edit-modal');
  await modal.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  await h.typeInto(this, modal.getByRole('textbox', { name: /Schedule name/i }), name, null, { name: 'Schedule name' });
  await choose(this, modal.getByRole('textbox', { name: 'Payee' }), payee, 'Payee');
  await choose(this, modal.getByRole('textbox', { name: 'Account' }), accountName, 'Account');
  await h.typeInto(this, modal.getByRole('textbox', { name: 'Amount' }), String(amount), null, { name: 'Amount' });
  await h.press(this, modal.getByRole('button', { name: 'Add', exact: true }), 'Add');
  try {
    await modal.waitFor({ state: 'detached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, `The schedule "${name}" was not added.`, { found: `the dialog says "${h.excerpt(await modal.innerText().catch(() => ''), 300)}"`, hint: 'A schedule needs a name, a payee, an account and an amount.' });
  }
});

/**
 * Checks that the schedules list shows a schedule with these fields (a table of fields and values: name, payee,
 * account, date, status, amount; the others may be anything).
 *
 * Example #1: Then the schedules list should show a schedule:
 * Example #2: And the schedules list should show a schedule:
 * Example #3: Then the schedules list should show a schedule:
 * Example #4: But the schedules list should show a schedule:
 * Example #5: And the schedules list should show a schedule:
 */
Then(/^the schedules list should show a schedule:$/, async function (table) {
  const want = {};
  for (const [k, v] of table.raw()) want[h.clean(k).toLowerCase()] = v;
  await nav.goTo(this, 'Schedules');
  const match = (r) => Object.entries(want).every(([f, v]) => (f === 'amount' ? h.sameAmount(r.cells.amount, v) : h.same(r.cells[f], v)));
  // Amounts are compared as numbers, so the rows are read and compared in Node.
  await eventually(this, () => tableRows(this), (rows) => rows.some(match), {
    message: `The schedules list shows no schedule with ${Object.entries(want).map(([k, v]) => `${k} ${v}`).join(', ')}.`,
    found: (rows) => `the schedules ${h.listed((rows || []).map((r) => ['name', 'payee', 'account', 'date', 'status', 'amount'].map((f) => r.cells[f]).filter(Boolean).join(' / ')))}`,
    hint: 'Name the fields as the list does: name, payee, account, date, status, amount.',
  });
});
