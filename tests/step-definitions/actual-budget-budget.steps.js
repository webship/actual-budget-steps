'use strict';

// The budget page (envelope budgeting): the month it shows and the month bar, the amount to budget (or
// overbudgeted) of the month, assigning money to a category, a category's budgeted, spent and balance amounts,
// rolling a category's overspending over to the next month, and the categories and category groups (add, rename,
// delete).
//
// The page shows the month of its month bar (`selected-budget-month`, its `data-month`); the steps read and change
// that month's column. A category is a line of the budget table (`budget-table`, a `row` with its
// `category-name`); a category group is a line of its own with the group's name.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./actual-budget-helpers');

const { friendly } = h;

/** Opens the budget page (the sidebar's "Budget") when another page shows. */
async function budgetPage(world) {
  await h.budgetOpen(world);
  const table = world.page.getByTestId('budget-table');
  if (!(await table.count())) await h.press(world.page.getByRole('link', { name: 'Budget', exact: true }));
  await table.waitFor({ state: 'visible', timeout: h.waitFor(world) });
  return table;
}

/** The lines of the budget table: [{ kind: 'group'|'category', name, group }]. */
async function lines(world) {
  const table = await budgetPage(world);
  return table.evaluate((t) => {
    let group = '';
    return [...t.querySelectorAll('[data-testid=row]')].map((r) => {
      const n = r.querySelector('[data-testid=category-name]');
      if (n) return { kind: 'category', name: n.textContent.trim(), group };
      const title = (r.querySelector('input') || {}).value || (r.textContent || '').replace(/[\d.,\s-]+$/, '').trim();
      group = title;
      return { kind: 'group', name: title, group: title };
    });
  });
}

/** The row of a category; fails with the categories the budget lists. */
async function categoryRow(world, name) {
  const all = await lines(world);
  const i = all.findIndex((l) => l.kind === 'category' && h.same(l.name, name));
  if (i < 0) throw friendly({ message: `The budget lists no category "${name}".`, hint: `It lists ${h.listed(all.filter((l) => l.kind === 'category').map((l) => l.name))}.` });
  return world.page.getByTestId('budget-table').getByTestId('row').nth(i);
}

/** The row of a category group; fails with the groups the budget lists. */
async function groupRow(world, name) {
  const all = await lines(world);
  const i = all.findIndex((l) => l.kind === 'group' && h.same(l.name, name));
  if (i < 0) throw friendly({ message: `The budget lists no category group "${name}".`, hint: `It lists ${h.listed(all.filter((l) => l.kind === 'group').map((l) => l.name))}.` });
  return world.page.getByTestId('budget-table').getByTestId('row').nth(i);
}

/** The value of a box the app just opened (focused), typed and confirmed with Enter. */
async function typeInFocused(world, value) {
  const page = world.page;
  await page.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'INPUT', null, { timeout: h.waitFor(world) });
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
}

/**
 * Assigns money to a category in the month the budget page shows: its "Budgeted" cell, the amount typed, Enter.
 *
 * Example #1: When I budget "300.00" for the category "Groceries"
 * Example #2: And I budget "60" for the category "Dining Out"
 * Example #3: When we budget "1,200.00" for the category "Rent"
 * Example #4: When I budget "0" for the category "Hobbies"
 * Example #5: And we budget "150.00" for the category "Utilities"
 */
When(/^(?:I|we) budget "([^"]*)" for the category "([^"]*)"$/, async function (amount, name) {
  const row = await categoryRow(this, name);
  const cell = row.getByTestId('budget').first();
  await cell.click();
  const input = cell.locator('input').first();
  await input.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  await input.fill(String(amount));
  await input.press('Enter');
  await this.page.waitForFunction((el) => !el.querySelector('input'), await cell.elementHandle(), { timeout: h.waitFor(this) }).catch(() => {});
});

const COLUMNS = { budgeted: 'budget', spent: 'category-month-spent', balance: 'balance' };

/**
 * Checks the budgeted, spent or balance amount of a category in the month the budget page shows.
 *
 * Example #1: Then the category "Groceries" should have "400.00" budgeted
 * Example #2: And the category "Groceries" should have "-150.55" spent
 * Example #3: Then the category "Groceries" should have "249.45" as balance
 * Example #4: But the category "Dining Out" should have "-42.75" as balance
 * Example #5: And the category "Rent" should have "1,200.00" budgeted
 */
Then(/^the category "([^"]*)" should have "([^"]*)" (budgeted|spent|as balance)$/, async function (name, amount, what) {
  const column = COLUMNS[what.replace('as ', '')];
  let shown = '';
  const deadline = Date.now() + 5000;
  do {
    const row = await categoryRow(this, name);
    shown = h.clean(await row.getByTestId(column).first().innerText());
    if (h.sameAmount(shown, amount)) return;
    await this.page.waitForTimeout(250);
  } while (Date.now() < deadline);
  throw friendly({ message: `The category "${name}" has ${shown} ${what}, not ${amount}.`, hint: `The budget page shows ${await h.selectedMonth(this)}.` });
});

/** The summary of the month the page shows: { label: 'To Budget'|'Overbudgeted', amount }. */
async function toBudget(world) {
  await budgetPage(world);
  const month = await h.selectedMonth(world);
  const name = new Date(`${month}-15T00:00:00`).toLocaleString('en-US', { month: 'long' });
  const texts = await world.page.getByTestId('budget-summary').allInnerTexts();
  const text = texts.map(h.clean).find((t) => t.toLowerCase().startsWith(name.toLowerCase())) || h.clean(texts[0] || '');
  const m = /(To Budget|Overbudgeted):\s*(-?\s*[\d.,]+)/i.exec(text);
  return m ? { label: m[1], amount: m[2].replace(/\s/g, ''), text } : { label: '', amount: '', text };
}

/**
 * Checks the amount left to budget in the month the budget page shows ("To Budget"); a negative amount is the
 * month's "Overbudgeted" amount.
 *
 * Example #1: Then the amount to budget should be "0.00"
 * Example #2: And the amount to budget should be "1,450.00"
 * Example #3: Then the amount to budget should be "-300.00"
 * Example #4: But the amount to budget should be "3,200.00"
 * Example #5: And the amount to budget should be "250"
 */
Then(/^the amount to budget should be "([^"]*)"$/, async function (amount) {
  let s;
  const deadline = Date.now() + 5000;
  do {
    s = await toBudget(this);
    if (h.sameAmount(s.amount, amount)) return;
    await this.page.waitForTimeout(250);
  } while (Date.now() < deadline);
  throw friendly({ message: `The amount to budget is ${s.amount || '(none)'}, not ${amount}.`, hint: `The month's summary says: ${s.text.slice(0, 200)}` });
});

/**
 * Moves the budget page to the next or the previous month (the arrows of the month bar), or back to this month.
 *
 * Example #1: When I go to the next month of the budget
 * Example #2: And I go to the previous month of the budget
 * Example #3: When we go to the next month of the budget
 * Example #4: When I go to this month of the budget
 * Example #5: And we go to the previous month of the budget
 */
When(/^(?:I|we) go to (the next|the previous|this) month of the budget$/, async function (which) {
  await budgetPage(this);
  const before = await h.selectedMonth(this);
  let want;
  if (which === 'this') {
    want = h.monthOf(0);
    if (before === want) return;
    await h.press(this.page.getByTitle('Today').or(this.page.getByRole('button', { name: 'Today' })));
  } else {
    const [y, m] = before.split('-').map(Number);
    const d = new Date(y, m - 1 + (which === 'the next' ? 1 : -1), 1);
    want = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    await h.press(this.page.getByTitle(which === 'the next' ? 'Next month' : 'Previous month'));
  }
  try {
    await this.page.waitForFunction((w) => {
      const el = document.querySelector('[data-testid=selected-budget-month]');
      return el && el.getAttribute('data-month') === w;
    }, want, { timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: `The budget page did not move to ${want}.`, cause: err, hint: `It shows ${await h.selectedMonth(this)}; the month bar strikes out the months outside the budget.` });
  }
});

/**
 * Checks the month the budget page shows: this month, next month or last month (counted from today), or a month
 * written YYYY-MM.
 *
 * Example #1: Then the budget should show this month
 * Example #2: And the budget should show next month
 * Example #3: Then the budget should show last month
 * Example #4: Then the budget should show the month "2027-01"
 * Example #5: But the budget should show the month "2026-12"
 */
Then(/^the budget should show (?:(this|next|last) month|the month "(\d{4}-\d{2})")$/, async function (which, month) {
  await budgetPage(this);
  const want = month || h.monthOf({ this: 0, next: 1, last: -1 }[which]);
  const shown = await h.selectedMonth(this);
  if (shown !== want) throw friendly({ message: `The budget page shows ${shown}, not ${want}.`, hint: 'Move it with `When I go to the next month of the budget`.' });
});

/** Opens the menu of a category's balance (the balance cell of the month). */
async function balanceMenu(world, name) {
  const row = await categoryRow(world, name);
  await h.press(row.getByTestId('balance').first().getByRole('button'));
  const menu = world.page.getByRole('menu').last();
  await menu.waitFor({ state: 'visible', timeout: h.waitFor(world) });
  return menu;
}

/**
 * Turns the rollover of a category's overspending on or off in the month the page shows (the balance menu's
 * "Rollover overspending" / "Remove overspending rollover"): with it on, an overspent balance carries over to next
 * month instead of coming out of next month's amount to budget.
 *
 * Example #1: When I turn on the overspending rollover of the category "Dining Out"
 * Example #2: And I turn off the overspending rollover of the category "Dining Out"
 * Example #3: When we turn on the overspending rollover of the category "Groceries"
 * Example #4: When we turn off the overspending rollover of the category "Hobbies"
 * Example #5: Given I turn on the overspending rollover of the category "Transport"
 */
When(/^(?:I|we) turn (on|off) the overspending rollover of the category "([^"]*)"$/, async function (how, name) {
  const menu = await balanceMenu(this, name);
  const on = menu.getByRole('button', { name: 'Rollover overspending' });
  const off = menu.getByRole('button', { name: 'Remove overspending rollover' });
  if (how === 'on' && (await on.count())) await h.press(on);
  else if (how === 'off' && (await off.count())) await h.press(off);
  else await this.page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached', timeout: h.waitFor(this) }).catch(() => {});
});

/**
 * Checks whether a category rolls its overspending over in the month the page shows (its balance menu offers to
 * remove the rollover when it is on).
 *
 * Example #1: Then the category "Dining Out" should roll over overspending
 * Example #2: And the category "Groceries" should not roll over overspending
 * Example #3: Then the category "Transport" should roll over overspending
 * Example #4: But the category "Rent" should not roll over overspending
 * Example #5: And the category "Hobbies" should not roll over overspending
 */
Then(/^the category "([^"]*)" should (roll|not roll) over overspending$/, async function (name, how) {
  const menu = await balanceMenu(this, name);
  const on = (await menu.getByRole('button', { name: 'Remove overspending rollover' }).count()) > 0;
  await this.page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached', timeout: h.waitFor(this) }).catch(() => {});
  if (on !== (how === 'roll')) throw friendly({ message: `The category "${name}" ${on ? 'rolls' : 'does not roll'} over its overspending.`, hint: `The month shown is ${await h.selectedMonth(this)}; the rollover is set per month and carries on to the months after.` });
});

/**
 * Adds a category group to the budget ("Add group", its name, Enter).
 *
 * Example #1: When I add the category group "Hobbies"
 * Example #2: And we add the category group "Pets"
 * Example #3: When I add the category group "Holidays"
 * Example #4: Given we add the category group "Car"
 * Example #5: When I add the category group "Giving"
 */
When(/^(?:I|we) add the category group "([^"]*)"$/, async function (name) {
  await budgetPage(this);
  await h.press(this.page.getByRole('button', { name: 'Add group' }));
  await typeInFocused(this, name);
  await groupRowWait(this, name);
});

async function groupRowWait(world, name) {
  const deadline = Date.now() + h.waitFor(world);
  while (Date.now() < deadline) {
    if ((await lines(world)).some((l) => l.kind === 'group' && h.same(l.name, name))) return;
    await world.page.waitForTimeout(200);
  }
  await groupRow(world, name);
}

/**
 * Adds a category to a category group (the group's "Add category" button, the name, Enter).
 *
 * Example #1: When I add the category "Pets" to the group "Everyday"
 * Example #2: And we add the category "Gym" to the group "Fun"
 * Example #3: When I add the category "Paints" to the group "Hobbies"
 * Example #4: Given we add the category "Insurance" to the group "Home"
 * Example #5: When I add the category "Gifts" to the group "Usual Expenses"
 */
When(/^(?:I|we) add the category "([^"]*)" to the group "([^"]*)"$/, async function (name, group) {
  const row = await groupRow(this, group);
  await row.hover();
  // The button shows while the pointer is over the group's line.
  await row.locator('button[aria-label="Add category"]').first().evaluate((b) => b.click());
  await typeInFocused(this, name);
  await this.page.keyboard.press('Escape');
  await categoryRowWait(this, name, group);
});

async function categoryRowWait(world, name, group) {
  const deadline = Date.now() + h.waitFor(world);
  while (Date.now() < deadline) {
    if ((await lines(world)).some((l) => l.kind === 'category' && h.same(l.name, name) && (!group || h.same(l.group, group)))) return;
    await world.page.waitForTimeout(200);
  }
  await categoryRow(world, name);
}

/**
 * Renames a category or a category group (its menu's "Rename": right-click on its name).
 *
 * Example #1: When I rename the category "Hobbies" to "Crafts"
 * Example #2: And I rename the category group "Fun" to "Leisure"
 * Example #3: When we rename the category "Dining Out" to "Eating Out"
 * Example #4: When we rename the category group "Everyday" to "Day to Day"
 * Example #5: Given I rename the category "Transport" to "Travel"
 */
When(/^(?:I|we) rename the category (group )?"([^"]*)" to "([^"]*)"$/, async function (isGroup, name, to) {
  const row = isGroup ? await groupRow(this, name) : await categoryRow(this, name);
  const target = isGroup ? row.getByText(name, { exact: true }).first() : row.getByTestId('category-name');
  await target.click({ button: 'right' });
  await h.press(this.page.getByRole('menu').last().getByRole('button', { name: 'Rename' }));
  await typeInFocused(this, to);
  if (isGroup) await groupRowWait(this, to);
  else await categoryRowWait(this, to);
});

/**
 * Deletes a category or a category group (its menu's "Delete"). A category with transactions asks where they go:
 * the step stops there, as the choice is the scenario's.
 *
 * Example #1: When I remove the category "Paints" from the budget
 * Example #2: And I remove the category group "Hobbies" from the budget
 * Example #3: When we remove the category "Gym" from the budget
 * Example #4: When we remove the category group "Pets" from the budget
 * Example #5: Given I remove the category "Gifts" from the budget
 */
When(/^(?:I|we) remove the category (group )?"([^"]*)" from the budget$/, async function (isGroup, name) {
  const row = isGroup ? await groupRow(this, name) : await categoryRow(this, name);
  const target = isGroup ? row.getByText(name, { exact: true }).first() : row.getByTestId('category-name');
  await target.click({ button: 'right' });
  await h.press(this.page.getByRole('menu').last().getByRole('button', { name: 'Delete' }));
  const deadline = Date.now() + h.waitFor(this);
  while (Date.now() < deadline) {
    const all = await lines(this);
    if (!all.some((l) => l.kind === (isGroup ? 'group' : 'category') && h.same(l.name, name))) return;
    const dialog = this.page.getByRole('dialog');
    if (await dialog.count()) {
      throw friendly({ message: `Deleting the category${isGroup ? ' group' : ''} "${name}" asks where its money goes.`, hint: `The dialog says: ${h.clean(await dialog.last().innerText()).slice(0, 200)}` });
    }
    await this.page.waitForTimeout(200);
  }
  throw friendly({ message: `The category${isGroup ? ' group' : ''} "${name}" was not deleted.`, hint: 'Is it the income group, or a category the app keeps?' });
});

/**
 * Checks that the budget lists a category (in a group, when named), a category group, or not.
 *
 * Example #1: Then the budget should list the category "Pets" in the group "Everyday"
 * Example #2: And the budget should not list the category "Paints"
 * Example #3: Then the budget should list the category group "Hobbies"
 * Example #4: But the budget should not list the category group "Pets"
 * Example #5: And the budget should list the category "Groceries"
 */
Then(/^the budget should (list|not list) the category (group )?"([^"]*)"(?: in the group "([^"]*)")?$/, async function (how, isGroup, name, group) {
  const all = await lines(this);
  const kind = isGroup ? 'group' : 'category';
  const hit = all.find((l) => l.kind === kind && h.same(l.name, name));
  const names = all.filter((l) => l.kind === kind).map((l) => (kind === 'category' ? `${l.name} (${l.group})` : l.name));
  if (how === 'list') {
    if (!hit) throw friendly({ message: `The budget lists no category${isGroup ? ' group' : ''} "${name}".`, hint: `It lists ${h.listed(names)}.` });
    if (group && !h.same(hit.group, group)) throw friendly({ message: `The category "${name}" is in the group "${hit.group}", not "${group}".`, hint: `It lists ${h.listed(names)}.` });
  } else if (hit) {
    throw friendly({ message: `The budget lists the category${isGroup ? ' group' : ''} "${name}".`, hint: kind === 'category' ? `It is in the group "${hit.group}".` : 'It is still there.' });
  }
});

module.exports = { budgetPage };
