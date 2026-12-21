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
const { eventually, ifShown } = require('webship-js/tests/step-definitions/webship');
const h = require('./actual-budget-helpers');

const { failure, isTimeout, waitBudget } = h;

const esc = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Opens the budget page (the sidebar's "Budget") when another page shows. */
async function budgetPage(world) {
  await h.budgetOpen(world);
  const table = world.page.getByTestId('budget-table');
  if (!(await table.count())) await h.press(world, world.page.getByRole('link', { name: 'Budget', exact: true }), 'Budget');
  try {
    await table.waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(world.page, 'The budget page did not open.', { hint: 'The sidebar\'s "Budget" opens it.' });
  }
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
  if (i < 0) throw failure(world.page, `The budget lists no category "${name}".`, { found: `the categories ${h.listed(all.filter((l) => l.kind === 'category').map((l) => l.name))}`, hint: `Add it first: \`When I add the category "${name}" to the group "…"\`.` });
  return world.page.getByTestId('budget-table').getByTestId('row').nth(i);
}

/** The row of a category group; fails with the groups the budget lists. */
async function groupRow(world, name) {
  const all = await lines(world);
  const i = all.findIndex((l) => l.kind === 'group' && h.same(l.name, name));
  if (i < 0) throw failure(world.page, `The budget lists no category group "${name}".`, { found: `the groups ${h.listed(all.filter((l) => l.kind === 'group').map((l) => l.name))}`, hint: `Add it first: \`When I add the category group "${name}"\`.` });
  return world.page.getByTestId('budget-table').getByTestId('row').nth(i);
}

/** Types a name into the box the app just opened (it has the focus) and confirms it with Enter; the box goes away. */
async function typeInOpenedBox(world, value, what) {
  const box = world.page.locator('input:focus');
  try {
    await box.waitFor({ state: 'visible', timeout: waitBudget(world, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(world.page, `No box opened for ${what}.`, { hint: 'The budget page opens a box for the name once its button or menu item is pressed.' });
  }
  await h.typeInto(world, box, value, 'Enter', { name: what, expect: false });
}

/** The line of a category group (by its title) or of a category (by its name), as a locator a step can wait on. */
function lineLocator(world, kind, name) {
  const rows = world.page.getByTestId('budget-table').getByTestId('row');
  const exact = new RegExp(`^\\s*${esc(name)}\\s*$`, 'i');
  if (kind === 'category') return rows.filter({ has: world.page.getByTestId('category-name').filter({ hasText: exact }) });
  return rows.filter({ hasNot: world.page.getByTestId('category-name') }).filter({ has: world.page.getByText(exact) });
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
When(/^(?:I |we )*budget "([^"]*)" for the category "([^"]*)"$/, async function (amount, name) {
  const row = await categoryRow(this, name);
  const cell = row.getByTestId('budget').first();
  await h.press(this, cell, `the budgeted amount of ${name}`);
  const input = cell.locator('input').first();
  await h.typeInto(this, input, String(amount), 'Enter', { name: `the budgeted amount of ${name}`, expect: false });
  try {
    await input.waitFor({ state: 'detached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(this.page, `The budgeted amount of "${name}" was not saved.`, { found: `the box still holds "${await input.inputValue().catch(() => '')}"`, hint: 'Type an amount, such as "300.00".' });
  }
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
  const row = await categoryRow(this, name);
  const cell = row.getByTestId(column).first();
  await eventually(this, async () => h.clean(await cell.innerText()), (shown) => h.sameAmount(shown, amount), {
    message: `The category "${name}" does not have ${amount} ${what}.`,
    found: (shown) => `${shown} ${what}`,
    hint: `The budget page shows ${await h.selectedMonth(this)}; move it with \`When I go to the next month of the budget\`.`,
  });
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
  await eventually(this, () => toBudget(this), (s) => h.sameAmount(s.amount, amount), {
    message: `The amount to budget is not ${amount}.`,
    found: (s) => (s ? `${s.amount || '(none)'}; the month's summary says "${h.excerpt(s.text, 200)}"` : '(none)'),
    hint: 'The month\'s summary at the top of the budget page shows it.',
  });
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
When(/^(?:I |we )*go to (the next|the previous|this) month of the budget$/, async function (which) {
  await budgetPage(this);
  const before = await h.selectedMonth(this);
  let want;
  if (which === 'this') {
    want = h.monthOf(0);
    if (before === want) return;
    await h.press(this, this.page.getByTitle('Today').or(this.page.getByRole('button', { name: 'Today' })), 'Today');
  } else {
    const [y, m] = before.split('-').map(Number);
    const d = new Date(y, m - 1 + (which === 'the next' ? 1 : -1), 1);
    want = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    await h.press(this, this.page.getByTitle(which === 'the next' ? 'Next month' : 'Previous month'), which === 'the next' ? 'Next month' : 'Previous month');
  }
  try {
    await this.page.locator(`[data-testid=selected-budget-month][data-month="${want}"]`).first().waitFor({ state: 'attached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(this.page, `The budget page did not move to ${want}.`, { found: `the month ${await h.selectedMonth(this)}`, hint: 'The month bar strikes out the months outside the budget.' });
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
  if (shown !== want) throw failure(this.page, `The budget page shows ${shown}, not ${want}.`, { hint: 'Move it with `When I go to the next month of the budget`.' });
});

/** Opens the menu of a category's balance (the balance cell of the month). */
async function balanceMenu(world, name) {
  const row = await categoryRow(world, name);
  await h.press(world, row.getByTestId('balance').first().getByRole('button'), `the balance of ${name}`);
  const menu = world.page.getByRole('menu').last();
  const on = menu.getByRole('button', { name: 'Remove overspending rollover' });
  const off = menu.getByRole('button', { name: 'Rollover overspending' });
  try {
    await on.or(off).first().waitFor({ state: 'visible', timeout: waitBudget(world, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(world.page, `The balance menu of the category "${name}" offers no overspending rollover.`, { found: `the menu items ${h.listed(await menu.getByRole('button').allInnerTexts().catch(() => []))}`, hint: 'The menu of a category\'s balance has it in each month.' });
  }
  return { menu, on, off };
}

/** Closes a menu with Escape and waits until it has gone. */
async function closeMenu(world, menu) {
  await world.page.keyboard.press('Escape');
  await menuGone(world, menu);
}

/** Whether a category rolls its overspending over: its balance menu offers to remove the rollover (opened, read, closed). */
async function rollsOver(world, name) {
  const { menu, on } = await balanceMenu(world, name);
  const rolls = await on.isVisible();
  await closeMenu(world, menu);
  return rolls;
}

/** Waits until the rollover of a category is on or off: the menu shows the change a moment after it is made. */
async function rolloverBecomes(world, name, wanted) {
  await eventually(world, () => rollsOver(world, name), (rolls) => rolls === wanted, {
    message: `The category "${name}" ${wanted ? 'does not roll' : 'still rolls'} over its overspending.`,
    found: (rolls) => (rolls ? 'its balance menu offers "Remove overspending rollover"' : 'its balance menu offers "Rollover overspending"'),
    hint: `The month shown is ${await h.selectedMonth(world)}; the rollover is set per month and carries on to the months after.`,
  });
}

async function menuGone(world, menu) {
  try {
    await menu.waitFor({ state: 'detached', timeout: waitBudget(world, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(world.page, 'The menu stayed open.', { hint: 'A menu closes once an item is pressed, or with Escape.' });
  }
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
When(/^(?:I |we )*turn (on|off) the overspending rollover of the category "([^"]*)"$/, async function (how, name) {
  // The menu offers to turn it on when it is off, and to remove it when it is on.
  const { menu, on: isOn, off: isOff } = await balanceMenu(this, name);
  if (how === 'on' && (await isOff.isVisible())) {
    await h.press(this, isOff, 'Rollover overspending');
    await menuGone(this, menu);
  } else if (how === 'off' && (await isOn.isVisible())) {
    await h.press(this, isOn, 'Remove overspending rollover');
    await menuGone(this, menu);
  } else {
    await closeMenu(this, menu);
    return;
  }
  await rolloverBecomes(this, name, how === 'on');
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
  await rolloverBecomes(this, name, how === 'roll');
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
When(/^(?:I |we )*add the category group "([^"]*)"$/, async function (name) {
  await budgetPage(this);
  await h.press(this, this.page.getByRole('button', { name: 'Add group' }), 'Add group');
  await typeInOpenedBox(this, name, 'the new group');
  await lineWait(this, 'group', name);
});

/** Waits for the line of a group or a category; on a miss, fails with the ones the budget lists. */
async function lineWait(world, kind, name, group) {
  try {
    await lineLocator(world, kind, name).first().waitFor({ state: 'attached', timeout: waitBudget(world, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    if (kind === 'group') await groupRow(world, name);
    else await categoryRow(world, name);
  }
  if (kind === 'category' && group) {
    const hit = (await lines(world)).find((l) => l.kind === 'category' && h.same(l.name, name));
    if (hit && !h.same(hit.group, group)) throw failure(world.page, `The category "${name}" was added to the group "${hit.group}", not "${group}".`, { hint: 'Each group has its own "Add category" button.' });
  }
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
When(/^(?:I |we )*add the category "([^"]*)" to the group "([^"]*)"$/, async function (name, group) {
  const row = await groupRow(this, group);
  // The button shows while the pointer is over the group's title: hover it, then click, as a person does.
  await row.getByText(new RegExp(`^\\s*${esc(group)}\\s*$`, 'i')).first().hover();
  await h.press(this, row.getByRole('button', { name: 'Add category' }), `Add category of ${group}`);
  await typeInOpenedBox(this, name, 'the new category');
  await this.page.keyboard.press('Escape');
  await lineWait(this, 'category', name, group);
});

/**
 * Renames a category or a category group (its menu's "Rename": right-click on its name).
 *
 * Example #1: When I rename the category "Hobbies" to "Crafts"
 * Example #2: And I rename the category group "Fun" to "Leisure"
 * Example #3: When we rename the category "Dining Out" to "Eating Out"
 * Example #4: When we rename the category group "Everyday" to "Day to Day"
 * Example #5: Given I rename the category "Transport" to "Travel"
 */
When(/^(?:I |we )*rename the category (group )?"([^"]*)" to "([^"]*)"$/, async function (isGroup, name, to) {
  const row = isGroup ? await groupRow(this, name) : await categoryRow(this, name);
  const target = isGroup ? row.getByText(name, { exact: true }).first() : row.getByTestId('category-name');
  await h.press(this, target, name, { button: 'right' });
  await h.press(this, this.page.getByRole('menu').last().getByRole('button', { name: 'Rename' }), 'Rename');
  await typeInOpenedBox(this, to, `the new name of ${name}`);
  await lineWait(this, isGroup ? 'group' : 'category', to);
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
When(/^(?:I |we )*remove the category (group )?"([^"]*)" from the budget$/, async function (isGroup, name) {
  const row = isGroup ? await groupRow(this, name) : await categoryRow(this, name);
  const target = isGroup ? row.getByText(name, { exact: true }).first() : row.getByTestId('category-name');
  await h.press(this, target, name, { button: 'right' });
  await h.press(this, this.page.getByRole('menu').last().getByRole('button', { name: 'Delete' }), 'Delete');
  // Either the line goes, or the app asks where the category's money goes.
  const line = lineLocator(this, isGroup ? 'group' : 'category', name);
  const dialog = this.page.getByRole('dialog');
  const gone = line.first().waitFor({ state: 'detached', timeout: waitBudget(this, 'step') }).then(() => 'gone');
  const asked = dialog.first().waitFor({ state: 'visible', timeout: waitBudget(this, 'step') }).then(() => 'asked');
  let outcome;
  try {
    outcome = await Promise.any([gone, asked]);
  } catch (err) {
    outcome = 'stayed';
  }
  if (outcome === 'asked' && (await line.count())) {
    throw failure(this.page, `Deleting the category${isGroup ? ' group' : ''} "${name}" asks where its money goes.`, { found: `the dialog says "${h.excerpt(await dialog.last().innerText(), 200)}"`, hint: 'Move its transactions to another category first.' });
  }
  if (outcome === 'stayed') throw failure(this.page, `The category${isGroup ? ' group' : ''} "${name}" was not deleted.`, { hint: 'Is it the income group, or a category the app keeps?' });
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
    if (!hit) throw failure(this.page, `The budget lists no category${isGroup ? ' group' : ''} "${name}".`, { found: h.listed(names), hint: 'Use the name the budget page shows.' });
    if (group && !h.same(hit.group, group)) throw failure(this.page, `The category "${name}" is in the group "${hit.group}", not "${group}".`, { found: h.listed(names), hint: 'Each category is listed under its group.' });
  } else if (hit) {
    throw failure(this.page, `The budget lists the category${isGroup ? ' group' : ''} "${name}".`, { found: kind === 'category' ? `it is in the group "${hit.group}"` : 'it is still there', hint: `Remove it first: \`When I remove the category${isGroup ? ' group' : ''} "${name}" from the budget\`.` });
  }
});

module.exports = { budgetPage };
