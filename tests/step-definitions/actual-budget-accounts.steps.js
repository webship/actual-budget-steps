'use strict';

// Accounts of the open budget: adding one ("Add account", "Create a local account": a name, a starting balance and
// "Off budget"), opening one from the sidebar, its balance, the totals of the sidebar ("All accounts", "On
// budget", "Off budget"), closing one (its menu's "Close account", with the account its balance moves to) and the
// sidebar's "Closed accounts".

const { When, Then } = require('@cucumber/cucumber');
const { eventually, setChecked, chooseOption } = require('webship-js/tests/step-definitions/webship');
const h = require('./actual-budget-helpers');

const { failure, isTimeout, waitBudget } = h;

const esc = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The account name at the top of an account's page, when it is exactly `name`. */
const accountTitle = (page, name) => page.getByTestId('account-name').filter({ hasText: new RegExp(`^\\s*${esc(h.clean(name))}\\s*$`, 'i') });

/** Opens an account of the sidebar (the closed ones too) and waits for its transactions. */
async function openAccount(world, name) {
  await h.budgetOpen(world);
  let { found, names } = await h.sidebarAccount(world, name);
  if (!found) {
    await h.showClosedAccounts(world);
    ({ found, names } = await h.sidebarAccount(world, name));
  }
  if (!found) throw failure(world.page, `The sidebar lists no account "${name}".`, { found: `the accounts ${h.listed(names)}`, hint: `Add it first: \`When I add the account "${name}" with a balance of "0"\`.` });
  await h.press(world, found.link, name);
  try {
    await world.page.getByTestId('transaction-table').waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
    await accountTitle(world.page, name).waitFor({ state: 'visible', timeout: waitBudget(world, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const shown = h.clean(await world.page.getByTestId('account-name').first().innerText().catch(() => ''));
    throw failure(world.page, `The account "${name}" did not open.`, { found: shown ? `the account "${shown}"` : 'no account page', hint: 'Open it from the sidebar\'s list of accounts.' });
  }
}

/**
 * Adds an account to the open budget ("Add account", "Create a local account") with its starting balance, and
 * waits for its page. "off-budget" ticks "Off budget" (investments, loans: tracked, not budgeted).
 *
 * Example #1: When I add the account "Holiday Fund" with a balance of "250.00"
 * Example #2: And I add the off-budget account "Pension" with a balance of "8,000.00"
 * Example #3: When we add the account "Everyday Checking" with a balance of "1500"
 * Example #4: Given I add the account "Cash" with a balance of "0"
 * Example #5: When we add the off-budget account "Car Loan" with a balance of "-4,500.00"
 */
When(/^(?:I |we )*add the (off-budget )?account "([^"]*)" with a balance of "([^"]*)"$/, async function (off, name, balance) {
  const page = this.page;
  await h.budgetOpen(this);
  await h.press(this, page.getByRole('button', { name: 'Add account' }), 'Add account');
  await h.press(this, page.getByRole('button', { name: 'Create a local account' }), 'Create a local account');
  const modal = page.getByTestId('add-local-account-modal');
  await modal.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  // The dialog's boxes re-render while they take focus: each is typed into as a person types, left with Tab, and
  // checked (webship-js's typeLocator says where the text went when it lands in another box).
  await h.typeInto(this, modal.getByLabel('Name:'), name, 'Tab', { name: 'Name' });
  // The balance box is not left before "Create": left, it shows the amount in the budget's number format.
  await h.typeInto(this, modal.getByLabel('Balance:'), String(balance).replace(/,/g, ''), null, { name: 'Balance' });
  if (off) await setChecked(modal.getByRole('checkbox', { name: 'Off budget' }), true, { timeout: waitBudget(this, 'lookup') });
  await h.press(this, modal.getByRole('button', { name: 'Create', exact: true }), 'Create');
  try {
    await modal.waitFor({ state: 'detached', timeout: waitBudget(this, 'step') });
    await page.getByTestId('account-name').filter({ hasText: new RegExp(`^\\s*${esc(name)}\\s*$`) }).waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const said = h.clean(await modal.innerText().catch(() => ''));
    throw failure(page, `The account "${name}" was not added.`, { found: said ? `the dialog says "${h.excerpt(said, 200)}"` : `the page shows "${h.clean(await page.getByTestId('account-name').first().innerText().catch(() => ''))}"`, hint: 'A name the budget has already is refused: use another one.' });
  }
});

/**
 * Opens an account from the sidebar (a closed one from "Closed accounts") and waits for its transactions.
 *
 * Example #1: When I open the account "Everyday Checking"
 * Example #2: And I open the account "Travel Card"
 * Example #3: When we open the account "Old Wallet"
 * Example #4: Given I open the account "Rainy Day Savings"
 * Example #5: When we open the account "Home Investment"
 */
When(/^(?:I |we )*open the account "([^"]*)"$/, async function (name) {
  await openAccount(this, name);
});

/**
 * Checks the balance of an account, as the sidebar shows it.
 *
 * Example #1: Then the account "Everyday Checking" should have a balance of "4,239.30"
 * Example #2: And the account "Holiday Fund" should have a balance of "250.00"
 * Example #3: Then the account "Travel Card" should have a balance of "-459.15"
 * Example #4: But the account "Old Wallet" should have a balance of "0.00"
 * Example #5: And the account "Rainy Day Savings" should have a balance of "5150"
 */
Then(/^the account "([^"]*)" should have a balance of "([^"]*)"$/, async function (name, amount) {
  await h.budgetOpen(this);
  let { found, names } = await h.sidebarAccount(this, name);
  if (!found) {
    await h.showClosedAccounts(this);
    ({ found, names } = await h.sidebarAccount(this, name));
  }
  if (!found) throw failure(this.page, `The sidebar lists no account "${name}".`, { found: `the accounts ${h.listed(names)}`, hint: 'Use the name the sidebar shows.' });
  // The balance follows a change a moment later: amounts are compared as numbers.
  await eventually(this, () => h.sidebarAccount(this, name), (r) => r.found && h.sameAmount(r.found.balance, amount), {
    message: `The account "${name}" does not have a balance of ${amount}.`,
    found: (r) => (r && r.found ? `the balance ${r.found.balance}` : 'the account is gone from the sidebar'),
    hint: 'The sidebar shows the balance after the account\'s name.',
  });
});

const TOTALS = { 'All accounts': 'sidebar-all-accounts-balance', 'On budget': 'sidebar-on-budget-balance', 'Off budget': 'sidebar-off-budget-balance' };

/**
 * Checks a total of the sidebar: "All accounts", "On budget" or "Off budget".
 *
 * Example #1: Then the "All accounts" total should be "24,267.30"
 * Example #2: And the "On budget" total should be "12,267.30"
 * Example #3: Then the "Off budget" total should be "12,000.00"
 * Example #4: But the "All accounts" total should be "0.00"
 * Example #5: And the "On budget" total should be "1250"
 */
Then(/^the "(All accounts|On budget|Off budget)" total should be "([^"]*)"$/, async function (which, amount) {
  await h.budgetOpen(this);
  const el = this.page.getByTestId(TOTALS[which]).first();
  try {
    await el.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(this.page, `The sidebar shows no "${which}" total.`, { hint: 'It shows "On budget" and "Off budget" only when the budget has accounts of that kind.' });
  }
  await eventually(this, async () => h.clean(await el.innerText()), (shown) => h.sameAmount(shown, amount), {
    message: `The "${which}" total is not ${amount}.`,
    found: (shown) => `the total ${shown}`,
    hint: 'The sidebar shows it beside the accounts.',
  });
});

/**
 * Closes an account (its menu's "Close account"). An account with money in it moves its balance to another
 * account, named with "moving its balance to".
 *
 * Example #1: When I close the account "Holiday Fund" moving its balance to "Everyday Checking"
 * Example #2: When I close the account "Old Card"
 * Example #3: And we close the account "Spare Savings" moving its balance to "Rainy Day Savings"
 * Example #4: When we close the account "Cash"
 * Example #5: Then I close the account "Travel Fund" moving its balance to "Everyday Checking"
 */
When(/^(?:I |we )*close the account "([^"]*)"(?: moving its balance to "([^"]*)")?$/, async function (name, target) {
  const page = this.page;
  await openAccount(this, name);
  await h.press(this, page.getByRole('button', { name: 'Account menu' }), 'Account menu');
  await h.press(this, page.getByRole('menu').getByRole('button', { name: 'Close account' }), 'Close account');
  const modal = page.getByTestId('close-account-modal');
  await modal.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  const confirm = modal.getByRole('button', { name: /^Close account$/i }).last();
  await confirm.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  // The dialog asks for the account the balance goes to only when there is a balance.
  const picker = modal.getByPlaceholder('Select account...');
  const hasBalance = await picker.isVisible();
  if (target) {
    if (!hasBalance) throw failure(page, `The account "${name}" has no balance to move.`, { hint: `Close it without "moving its balance to": \`When I close the account "${name}"\`.` });
    await chooseOption(page, picker, target, { world: this, name: 'the account the balance goes to' });
  } else if (hasBalance) {
    throw failure(page, `The account "${name}" has a balance to move before it closes.`, { found: `the dialog says "${h.excerpt(await modal.innerText(), 160)}"`, hint: `Name the account it goes to: \`When I close the account "${name}" moving its balance to "…"\`.` });
  }
  await h.press(this, confirm, 'Close account');
  try {
    await modal.waitFor({ state: 'detached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, `The account "${name}" was not closed.`, { found: `the dialog says "${h.excerpt(await modal.innerText().catch(() => ''), 200)}"`, hint: 'Name an open account to move the balance to.' });
  }
});

/**
 * Checks whether an account is closed: listed under "Closed accounts" of the sidebar, or among the open ones.
 *
 * Example #1: Then the account "Old Wallet" should be closed
 * Example #2: And the account "Everyday Checking" should be open
 * Example #3: Then the account "Holiday Fund" should be closed
 * Example #4: But the account "Travel Card" should be open
 * Example #5: And the account "Spare Savings" should be closed
 */
Then(/^the account "([^"]*)" should be (closed|open)$/, async function (name, state) {
  await h.budgetOpen(this);
  const page = this.page;
  // The sidebar says "Closed: <name>" while the list is folded; listed, the account is under the "Closed accounts" button.
  await h.showClosedAccounts(this);
  // A read of the sidebar's order (the account links before or after the "Closed accounts" button); no landmark scopes it.
  const where = await page.evaluate((n) => {
    const button = [...document.querySelectorAll('button')].find((b) => /^Closed accounts/.test(b.textContent.trim()));
    const links = [...document.querySelectorAll('a[href^="/accounts/"]')].filter((a) => a.innerText.trim().toLowerCase().startsWith(n.toLowerCase()));
    if (!links.length) return 'missing';
    if (!button) return 'open';
    const after = links.some((a) => button.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
    return after ? 'closed' : 'open';
  }, h.clean(name));
  if (where === 'missing') {
    const { names } = await h.sidebarAccount(this, name);
    throw failure(page, `The sidebar lists no account "${name}".`, { found: `the accounts ${h.listed(names)}`, hint: 'Use the name the sidebar shows.' });
  }
  if (where !== state) throw failure(page, `The account "${name}" is ${where}, not ${state}.`, { hint: 'Closed accounts are listed under "Closed accounts" at the foot of the sidebar.' });
});

module.exports = { openAccount };
