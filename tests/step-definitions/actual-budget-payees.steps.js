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

const { friendly } = h;

/** The lines of the list of the page shown: their text, and the text of each cell by its test hook. */
async function tableRows(world) {
  const table = world.page.getByTestId('table').first();
  await table.waitFor({ state: 'visible', timeout: h.waitFor(world) });
  // The list fills in a moment after it shows.
  await world.page.waitForTimeout(300);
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
  if ((how === 'show') !== shown) throw friendly({ message: `The payees list ${shown ? 'shows' : 'does not show'} "${name}".`, hint: `It lists ${h.listed(all.map((p) => p.name))}.` });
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
When(/^(?:I|we) rename the payee "([^"]*)" to "([^"]*)"$/, async function (name, to) {
  const all = await payees(this);
  const i = all.findIndex((p) => h.same(p.name, name));
  if (i < 0) throw friendly({ message: `The payees list has no payee "${name}".`, hint: `It lists ${h.listed(all.map((p) => p.name))}.` });
  const row = this.page.getByTestId('table').getByTestId('row').nth(i);
  await row.getByText(all[i].name, { exact: true }).first().click();
  const input = row.locator('input').first();
  await input.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  await input.fill(to);
  await input.press('Enter');
  const deadline = Date.now() + h.waitFor(this);
  while (Date.now() < deadline) {
    if ((await payees(this)).some((p) => h.same(p.name, to))) return;
    await this.page.waitForTimeout(200);
  }
  throw friendly({ message: `The payee "${name}" was not renamed to "${to}".`, hint: 'A name the list has already merges the two payees after a question.' });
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
  if (!p) throw friendly({ message: `The payees list has no payee "${name}".`, hint: `It lists ${h.listed(all.map((x) => x.name))}.` });
  const shown = /(\d+)/.test(p.rules) ? Number(/(\d+)/.exec(p.rules)[1]) : 0;
  if (shown !== want) throw friendly({ message: `The payee "${name}" has ${shown || 'no'} rule(s), not ${want || 'none'}.`, hint: `The payees list says "${p.rules}".` });
});

/** The rules of the rules list: { conditions, actions }. */
async function rules(world) {
  await nav.goTo(world, 'Rules');
  return (await tableRows(world)).map((r) => ({ conditions: h.clean(r.cells.conditions), actions: h.clean(r.cells.actions) }));
}

/** Picks an option of the app's popover select (a field or an operator of the rule dialog). */
async function pick(world, button, option) {
  await h.press(button);
  const choice = world.page.locator('[data-popover]').getByRole('button', { name: option, exact: true });
  try {
    await choice.first().waitFor({ state: 'visible', timeout: 5000 });
  } catch (err) {
    const offered = await world.page.locator('[data-popover]').getByRole('button').allInnerTexts().catch(() => []);
    throw friendly({ message: `The rule dialog offers no "${option}".`, cause: err, hint: `It offers ${h.listed(offered)}.` });
  }
  await h.press(choice);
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
When(/^(?:I|we) add a rule setting the (\w+) to "([^"]*)" when the (\w+) (is|is not|contains|does not contain|matches|is one of) "([^"]*)"$/, async function (actionField, actionValue, field, op, value) {
  const page = this.page;
  await nav.goTo(this, 'Rules');
  await h.press(page.getByRole('button', { name: 'Add new rule' }));
  const modal = page.getByTestId('edit-rule-modal');
  await modal.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  const condition = modal.getByTestId('condition-list').getByTestId('editor-row').first();
  if (!h.same(await condition.getByTestId('field-select').getByRole('button').innerText(), field)) await pick(this, condition.getByTestId('field-select').getByRole('button'), field);
  if (!h.same(await condition.getByTestId('op-select').getByRole('button').innerText(), op)) await pick(this, condition.getByTestId('op-select').getByRole('button'), op);
  await h.typeInto(this, condition.getByRole('textbox').first(), value, 'Enter');
  const action = modal.getByTestId('action-list').getByTestId('editor-row').first();
  if (!h.same(await action.getByTestId('field-select').getByRole('button').innerText(), actionField)) await pick(this, action.getByTestId('field-select').getByRole('button'), actionField);
  await h.typeInto(this, action.getByRole('textbox').first(), actionValue, 'Enter');
  await h.press(modal.getByRole('button', { name: 'Save' }));
  try {
    await modal.waitFor({ state: 'detached', timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: 'The rule was not saved.', cause: err, hint: `The dialog says: ${h.clean(await modal.innerText().catch(() => '')).slice(0, 300)}` });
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
  const has = (a, b) => h.clean(a).toLowerCase().includes(h.clean(b).toLowerCase());
  let all = [];
  const deadline = Date.now() + 5000;
  do {
    all = await rules(this);
    if (all.some((r) => has(r.conditions, conditions) && has(r.actions, actions))) return;
    await this.page.waitForTimeout(250);
  } while (Date.now() < deadline);
  throw friendly({ message: `The rules list shows no rule "${conditions}" that does "${actions}".`, hint: `It lists ${h.listed(all.map((r) => `${r.conditions} → ${r.actions}`))}.` });
});

/** Types in a box of the schedule dialog and picks the option of its list. */
async function choose(world, input, value) {
  await input.pressSequentially(value);
  const option = world.page.getByRole('option').filter({ hasText: value }).first();
  try {
    await option.waitFor({ state: 'visible', timeout: 5000 });
  } catch (err) {
    throw friendly({ message: `The schedule dialog offers no "${value}".`, cause: err, hint: 'A payee is made when it is new ("Create payee"); an account must be one of the budget.' });
  }
  await option.click();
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
When(/^(?:I|we) add a schedule "([^"]*)" paying "([^"]*)" to "([^"]*)" from the account "([^"]*)"$/, async function (name, amount, payee, accountName) {
  const page = this.page;
  await nav.goTo(this, 'Schedules');
  await h.press(page.getByRole('button', { name: 'Add new schedule' }));
  const modal = page.getByTestId('schedule-edit-modal');
  await modal.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  await modal.getByRole('textbox', { name: /Schedule name/i }).fill(name);
  await choose(this, modal.getByRole('textbox', { name: 'Payee' }), payee);
  await choose(this, modal.getByRole('textbox', { name: 'Account' }), accountName);
  await modal.getByRole('textbox', { name: 'Amount' }).fill(String(amount));
  await h.press(modal.getByRole('button', { name: 'Add', exact: true }));
  try {
    await modal.waitFor({ state: 'detached', timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: `The schedule "${name}" was not added.`, cause: err, hint: `The dialog says: ${h.clean(await modal.innerText().catch(() => '')).slice(0, 300)}` });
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
  let rows = [];
  const deadline = Date.now() + 5000;
  const match = (r) => Object.entries(want).every(([f, v]) => (f === 'amount' ? h.sameAmount(r.cells.amount, v) : h.same(r.cells[f], v)));
  do {
    rows = await tableRows(this);
    if (rows.some(match)) return;
    await this.page.waitForTimeout(250);
  } while (Date.now() < deadline);
  throw friendly({ message: `The schedules list shows no schedule with ${Object.entries(want).map(([k, v]) => `${k} ${v}`).join(', ')}.`, hint: `It lists ${h.listed(rows.map((r) => ['name', 'payee', 'account', 'date', 'status', 'amount'].map((f) => r.cells[f]).filter(Boolean).join(' / ')))}.` });
});
