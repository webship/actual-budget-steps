'use strict';

// Accounts of the open budget: adding one ("Add account", "Create a local account": a name, a starting balance and
// "Off budget"), opening one from the sidebar, its balance, the totals of the sidebar ("All accounts", "On
// budget", "Off budget"), closing one (its menu's "Close account", with the account its balance moves to) and the
// sidebar's "Closed accounts".

const { When, Then } = require('@cucumber/cucumber');
const h = require('./actual-budget-helpers');

const { friendly } = h;

/** Opens an account of the sidebar (the closed ones too) and waits for its transactions. */
async function openAccount(world, name) {
  await h.budgetOpen(world);
  let { found, names } = await h.sidebarAccount(world, name);
  if (!found) {
    await h.showClosedAccounts(world);
    ({ found, names } = await h.sidebarAccount(world, name));
  }
  if (!found) throw friendly({ message: `The sidebar lists no account "${name}".`, hint: `It lists ${h.listed(names)}.` });
  await h.press(found.link);
  await world.page.getByTestId('transaction-table').waitFor({ state: 'visible', timeout: h.waitFor(world) });
  await world.page.waitForFunction((n) => {
    const el = document.querySelector('[data-testid=account-name]');
    return el && el.textContent.trim().toLowerCase() === n.toLowerCase();
  }, h.clean(name), { timeout: h.waitFor(world) }).catch(() => {});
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
When(/^(?:I|we) add the (off-budget )?account "([^"]*)" with a balance of "([^"]*)"$/, async function (off, name, balance) {
  const page = this.page;
  await h.budgetOpen(this);
  await h.press(page.getByRole('button', { name: 'Add account' }));
  await h.press(page.getByRole('button', { name: 'Create a local account' }));
  const modal = page.getByTestId('add-local-account-modal');
  await modal.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  // The dialog's boxes re-render while they take focus: a value typed as a person does can land in the box that had
  // focus a moment before. Each box gets its value in one browser task (as the app's own tests do), checked after.
  const wanted = [[modal.getByLabel('Name:'), name], [modal.getByLabel('Balance:'), String(balance).replace(/,/g, '')]];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    for (const [box, value] of wanted) {
      await box.evaluate((el, v) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
    }
    let ok = true;
    for (const [box, value] of wanted) ok = ok && (await box.inputValue()) === value;
    if (ok) break;
    await page.waitForTimeout(200);
  }
  if (off) await modal.getByRole('checkbox', { name: 'Off budget' }).check();
  await h.press(modal.getByRole('button', { name: 'Create', exact: true }));
  try {
    await modal.waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForFunction((n) => {
      const el = document.querySelector('[data-testid=account-name]');
      return el && el.textContent.trim() === n;
    }, name, { timeout: 15000 });
  } catch (err) {
    const errors = await modal.innerText().catch(() => '');
    throw friendly({ message: `The account "${name}" was not added.`, cause: err, hint: errors ? `The dialog says: ${h.clean(errors).slice(0, 200)}` : `The browser is at ${page.url()}.` });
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
When(/^(?:I|we) open the account "([^"]*)"$/, async function (name) {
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
  if (!found) throw friendly({ message: `The sidebar lists no account "${name}".`, hint: `It lists ${h.listed(names)}.` });
  // The balance follows a change a moment later.
  const deadline = Date.now() + 5000;
  while (!h.sameAmount(found.balance, amount) && Date.now() < deadline) {
    await this.page.waitForTimeout(200);
    ({ found } = await h.sidebarAccount(this, name));
  }
  if (!h.sameAmount(found.balance, amount)) throw friendly({ message: `The account "${name}" has a balance of ${found.balance}, not ${amount}.`, hint: 'The sidebar shows the balance after the account\'s name.' });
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
  const el = this.page.getByTestId(TOTALS[which]);
  if (!(await el.count())) throw friendly({ message: `The sidebar shows no "${which}" total.`, hint: 'It shows "On budget" and "Off budget" only when the budget has accounts of that kind.' });
  let shown = '';
  const deadline = Date.now() + 5000;
  do {
    shown = h.clean(await el.first().innerText());
    if (h.sameAmount(shown, amount)) return;
    await this.page.waitForTimeout(200);
  } while (Date.now() < deadline);
  throw friendly({ message: `The "${which}" total is ${shown}, not ${amount}.`, hint: 'The sidebar shows it beside the accounts.' });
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
When(/^(?:I|we) close the account "([^"]*)"(?: moving its balance to "([^"]*)")?$/, async function (name, target) {
  const page = this.page;
  await openAccount(this, name);
  await h.press(page.getByRole('button', { name: 'Account menu' }));
  await h.press(page.getByRole('menu').getByRole('button', { name: 'Close account' }));
  const modal = page.getByTestId('close-account-modal');
  await modal.waitFor({ state: 'visible', timeout: h.waitFor(this) });
  const picker = modal.getByPlaceholder('Select account...');
  if (target) {
    if (!(await picker.count())) throw friendly({ message: `The account "${name}" has no balance to move.`, hint: `Close it without "moving its balance to": \`When I close the account "${name}"\`.` });
    await picker.fill(target);
    await page.keyboard.press('Enter');
  } else if (await picker.count()) {
    const said = h.clean(await modal.innerText());
    throw friendly({ message: `The account "${name}" has a balance to move before it closes.`, hint: `Name the account it goes to: \`When I close the account "${name}" moving its balance to "…"\`. The dialog says: ${said.slice(0, 160)}` });
  }
  await h.press(modal.getByRole('button', { name: /^Close account$/i }).last());
  try {
    await modal.waitFor({ state: 'detached', timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: `The account "${name}" was not closed.`, cause: err, hint: `The dialog says: ${h.clean(await modal.innerText().catch(() => '')).slice(0, 200)}` });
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
    throw friendly({ message: `The sidebar lists no account "${name}".`, hint: `It lists ${h.listed(names)}.` });
  }
  if (where !== state) throw friendly({ message: `The account "${name}" is ${where}, not ${state}.`, hint: 'Closed accounts are listed under "Closed accounts" at the foot of the sidebar.' });
});

module.exports = { openAccount };
