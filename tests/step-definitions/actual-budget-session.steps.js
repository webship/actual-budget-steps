'use strict';

// Signing in to the budget server and the budget files: the sign-in page (one server password), signing out
// (the server menu), the budget files list, opening a file and starting a new one.
//
// The server has one password. The accounts of cucumber.js (worldParameters.users) name who uses it: a handle
// and its password. The server refuses a wrong password, and after five wrong ones in 15 minutes from one
// address it refuses every sign-in for a while: keep the refusal scenarios few.

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./actual-budget-helpers');

const { friendly } = h;

async function signIn(world, password) {
  const page = world.page;
  await page.goto(h.appUrl(world, '/login'));
  const box = page.getByRole('textbox', { name: 'Password' }).first();
  try {
    await box.waitFor({ state: 'visible', timeout: h.waitFor(world) });
  } catch (err) {
    throw friendly({
      message: 'The sign-in page shows no "Password" box.',
      cause: err,
      hint: /bootstrap/.test(page.url()) ? 'The server has no password yet: its first-run setup shows. Build the site first (it sets the password).' : `The browser is at ${page.url()}. Is LAUNCH_URL the budget app?`,
    });
  }
  await box.fill(password);
  await h.press(page.getByRole('button', { name: 'Sign in' }));
}

/**
 * Signs in to the budget server with the password of an account of cucumber.js (worldParameters.users), and waits
 * for the app: the budget files list, or the first-run welcome when the server holds no file yet.
 *
 * Example #1: Given I sign in to the budget server as "administrator"
 * Example #2: When I sign in to the budget server as "administrator"
 * Example #3: Given we sign in to the budget server as "administrator"
 * Example #4: When we sign in to the budget server as "owner"
 * Example #5: And I sign in to the budget server as "treasurer"
 */
When(/^(?:I|we) sign in to the budget server as "([^"]*)"$/, async function (handle) {
  const { password } = h.account(this, handle);
  this.budgetHandle = handle;
  await signIn(this, password);
  await h.signedIn(this);
});

/**
 * Types a password on the sign-in page and sends it, without waiting for the app (a wrong one is refused there).
 *
 * Example #1: When I sign in to the budget server with the password "not-the-password"
 * Example #2: When we sign in to the budget server with the password "wrong"
 * Example #3: And I sign in to the budget server with the password "123456"
 * Example #4: When I sign in to the budget server with the password ""
 * Example #5: Given we sign in to the budget server with the password "guess"
 */
When(/^(?:I|we) sign in to the budget server with the password "([^"]*)"$/, async function (password) {
  await signIn(this, password);
});

/**
 * Checks that the sign-in page refused the password, with the message it shows ("Invalid password").
 *
 * Example #1: Then the sign-in should be refused with "Invalid password"
 * Example #2: And the sign-in should be refused with "Invalid password"
 * Example #3: Then the sign-in should be refused with "invalid"
 * Example #4: But the sign-in should be refused with "Invalid password"
 * Example #5: Then the sign-in should be refused with "password"
 */
Then(/^the sign-in should be refused with "([^"]*)"$/, async function (text) {
  const page = this.page;
  const message = page.getByText(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')).filter({ hasNot: page.getByRole('button') });
  try {
    await page.waitForFunction(() => /\/login\b/.test(location.pathname), null, { timeout: 3000 });
    await message.first().waitFor({ state: 'visible', timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({
      message: `The sign-in was not refused with "${text}".`,
      cause: err,
      hint: /\/login\b/.test(page.url()) ? `The sign-in page says: ${h.clean(await page.locator('body').innerText().catch(() => '')).slice(0, 200)}` : `The app opened (${page.url()}): the password was accepted.`,
    });
  }
});

/**
 * Signs out of the budget server (the server menu of the top bar: "Sign out") and waits for the sign-in page.
 *
 * Example #1: When I sign out of the budget server
 * Example #2: And we sign out of the budget server
 * Example #3: Then I sign out of the budget server
 * Example #4: When we sign out of the budget server
 * Example #5: Given I sign out of the budget server
 */
When(/^(?:I|we) sign out of the budget server$/, async function () {
  const page = this.page;
  const server = page.getByRole('button', { name: /^Server (online|offline)$/ });
  if (!(await server.count())) throw friendly({ message: 'The app shows no server button ("Server online") to sign out with.', hint: `Sign in first. The browser is at ${page.url()}.` });
  await h.press(server);
  await h.press(page.getByRole('menu').getByRole('button', { name: 'Sign out' }));
  await page.getByRole('button', { name: 'Sign in' }).waitFor({ state: 'visible', timeout: h.waitFor(this) });
});

/**
 * Checks that the sign-in page shows (its "Password" box and "Sign in" button): signed out.
 *
 * Example #1: Then I should be on the sign-in page of the budget server
 * Example #2: And I should be on the sign-in page of the budget server
 * Example #3: Then we should be on the sign-in page of the budget server
 * Example #4: But I should be on the sign-in page of the budget server
 * Example #5: And we should be on the sign-in page of the budget server
 */
Then(/^(?:I|we) should be on the sign-in page of the budget server$/, async function () {
  const page = this.page;
  try {
    await page.getByRole('button', { name: 'Sign in' }).waitFor({ state: 'visible', timeout: h.waitFor(this) });
    await page.getByRole('textbox', { name: 'Password' }).first().waitFor({ state: 'visible', timeout: 1000 });
  } catch (err) {
    throw friendly({ message: 'The sign-in page is not shown.', cause: err, hint: `The browser is at ${page.url()}.` });
  }
});

/**
 * Opens a budget file from the budget files list (the list of the server, or "Switch file" of the budget menu when
 * a budget is open) and waits for its budget page.
 *
 * Example #1: When I open the budget file "Household Sample"
 * Example #2: Given I open the budget file "Household Sample"
 * Example #3: When we open the budget file "Family Budget"
 * Example #4: And I open the budget file "Club Treasury"
 * Example #5: Given we open the budget file "Household Sample"
 */
When(/^(?:I|we) open the budget file "([^"]*)"$/, async function (name) {
  const page = this.page;
  const grid = await h.filesList(this);
  const names = await h.fileNames(grid);
  const i = names.findIndex((n) => h.same(n, name));
  if (i < 0) throw friendly({ message: `The budget files list has no file "${name}".`, hint: `It lists ${h.listed(names)}.` });
  await h.press(grid.getByRole('row').nth(i));
  try {
    await page.getByTestId('budget-table').waitFor({ state: 'visible', timeout: h.waitFor(this) * 2 });
  } catch (err) {
    throw friendly({ message: `The budget file "${name}" did not open.`, cause: err, hint: `The browser is at ${page.url()}.` });
  }
  await h.closeWelcome(this);
});

/**
 * Starts a new, empty budget file on the server ("Create new file", or "Start budgeting" on a server with no file
 * yet) and names it. The file is deleted from the server after the scenario.
 *
 * Example #1: When I start a new budget file "Scratch Budget"
 * Example #2: Given I start a new budget file "Scratch Budget"
 * Example #3: When we start a new budget file "Trip Planning"
 * Example #4: And I start a new budget file "Reconcile Practice"
 * Example #5: Given we start a new budget file "Import Practice"
 */
When(/^(?:I|we) start a new budget file "([^"]*)"$/, async function (name) {
  const page = this.page;
  if (!this.budgetFilesBefore) this.budgetFilesBefore = new Set((await h.serverFiles(this)).map((f) => f.fileId));
  this.budgetFilesMade = (this.budgetFilesMade || 0) + 1;
  const start = page.getByRole('button', { name: 'Start budgeting' });
  if (await start.count()) await h.press(start);
  else {
    await h.filesList(this);
    await h.press(page.getByRole('button', { name: 'Create new file' }));
  }
  await page.getByTestId('budget-table').waitFor({ state: 'visible', timeout: h.waitFor(this) * 2 });
  await h.closeWelcome(this);
  // Name it: the budget menu's "Rename budget" turns the name into a box.
  await h.press(page.getByTestId('budget-name'));
  await h.press(page.getByRole('menu').getByRole('button', { name: 'Rename budget' }));
  const box = page.locator('[data-testid=budget-name] input, input[value]').filter({ visible: true }).first();
  const input = (await box.count()) ? box : page.locator(':focus');
  await input.fill(name);
  await input.press('Enter');
  try {
    await page.waitForFunction((n) => {
      const el = document.querySelector('[data-testid=budget-name]');
      return el && !el.querySelector('input') && el.textContent.trim() === n;
    }, name, { timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: `The new budget file was not named "${name}".`, cause: err, hint: `The sidebar says "${h.clean(await page.getByTestId('budget-name').innerText().catch(() => ''))}".` });
  }
});

/**
 * Checks the name of the open budget (the budget menu at the top of the sidebar).
 *
 * Example #1: Then the open budget file should be "Household Sample"
 * Example #2: And the open budget file should be "Scratch Budget"
 * Example #3: Then the open budget file should be "Trip Planning"
 * Example #4: But the open budget file should be "Family Budget"
 * Example #5: And the open budget file should be "Club Treasury"
 */
Then(/^the open budget file should be "([^"]*)"$/, async function (name) {
  await h.budgetOpen(this);
  const shown = h.clean(await this.page.getByTestId('budget-name').innerText());
  if (!h.same(shown, name)) throw friendly({ message: `The open budget file is "${shown}", not "${name}".`, hint: 'The name shows at the top of the sidebar.' });
});

/**
 * Checks the budget files list of the server (opened through "Switch file" when a budget is open).
 *
 * Example #1: Then the budget files list should show "Household Sample"
 * Example #2: And the budget files list should not show "Scratch Budget"
 * Example #3: Then the budget files list should show "Trip Planning"
 * Example #4: But the budget files list should not show "Old Budget"
 * Example #5: And the budget files list should show "Household Sample"
 */
Then(/^the budget files list should (show|not show) "([^"]*)"$/, async function (how, name) {
  const grid = await h.filesList(this);
  const names = await h.fileNames(grid);
  const shown = names.some((n) => h.same(n, name));
  if (how === 'show' && !shown) throw friendly({ message: `The budget files list does not show "${name}".`, hint: `It lists ${h.listed(names)}.` });
  if (how === 'not show' && shown) throw friendly({ message: `The budget files list shows "${name}".`, hint: `It lists ${h.listed(names)}.` });
});

/**
 * Goes back to the budget files list from an open budget (the budget menu's "Switch file").
 *
 * Example #1: When I go back to the budget files list
 * Example #2: And we go back to the budget files list
 * Example #3: Then I go back to the budget files list
 * Example #4: When we go back to the budget files list
 * Example #5: Given I go back to the budget files list
 */
When(/^(?:I|we) go back to the budget files list$/, async function () {
  await h.budgetOpen(this);
  await h.filesList(this);
});

module.exports = { signIn };
