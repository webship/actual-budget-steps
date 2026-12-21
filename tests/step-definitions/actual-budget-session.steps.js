'use strict';

// Signing in to the budget server and the budget files: the sign-in page (one server password), signing out
// (the server menu), the budget files list, opening a file and starting a new one.
//
// The server has one password. The accounts of cucumber.js (worldParameters.users) name who uses it: a handle
// and its password. The server refuses a wrong password, and after five wrong ones in 15 minutes from one
// address it refuses every sign-in for a while: keep the refusal scenarios few.

const { Given, When, Then } = require('@cucumber/cucumber');
const { gotoUrl, fillLocator } = require('webship-js/tests/step-definitions/webship');
const h = require('./actual-budget-helpers');

const { failure, isTimeout, waitBudget } = h;

async function signIn(world, password) {
  const page = world.page;
  await gotoUrl(page, h.appUrl(world, '/login'));
  await world.smartSettle();
  const box = page.getByRole('textbox', { name: 'Password' }).first();
  try {
    await box.waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, 'The sign-in page shows no "Password" box.', {
      hint: /bootstrap/.test(page.url()) ? 'The server has no password yet: its first-run setup shows. Build the site first (it sets the password).' : 'Is LAUNCH_URL the budget app?',
    });
  }
  await fillLocator(page, box, password, 'Password');
  await h.press(world, page.getByRole('button', { name: 'Sign in' }), 'Sign in');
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
When(/^(?:I |we )*sign in to the budget server as "([^"]*)"$/, async function (handle) {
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
When(/^(?:I |we )*sign in to the budget server with the password "([^"]*)"$/, async function (password) {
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
    await page.waitForURL(/\/login\b/, { timeout: waitBudget(this, 'step') });
    await message.first().waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const onLogin = /\/login\b/.test(page.url());
    throw failure(page, `The sign-in was not refused with "${text}".`, {
      found: onLogin ? `the sign-in page says "${h.excerpt(await page.locator('body').innerText().catch(() => ''), 200)}"` : 'the app opened: the password was accepted',
      hint: 'Use the words of the refusal the sign-in page shows, such as "Invalid password".',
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
When(/^(?:I |we )*sign out of the budget server$/, async function () {
  const page = this.page;
  const server = page.getByRole('button', { name: /^Server (online|offline)$/ });
  try {
    await server.first().waitFor({ state: 'visible', timeout: waitBudget(this, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, 'The app shows no server button ("Server online") to sign out with.', { hint: 'Sign in first: `When I sign in to the budget server as "administrator"`.' });
  }
  await h.press(this, server, 'Server online');
  await h.press(this, page.getByRole('menu').getByRole('button', { name: 'Sign out' }), 'Sign out');
  try {
    await page.getByRole('button', { name: 'Sign in' }).waitFor({ state: 'visible', timeout: waitBudget(this, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, 'The sign-in page did not show after signing out.', { hint: 'The server menu of the top bar has "Sign out".' });
  }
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
Then(/^(?:I |we )*should be on the sign-in page of the budget server$/, async function () {
  const page = this.page;
  try {
    await page.getByRole('button', { name: 'Sign in' }).waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
    await page.getByRole('textbox', { name: 'Password' }).first().waitFor({ state: 'visible', timeout: waitBudget(this, 'lookup') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, 'The sign-in page is not shown.', { hint: 'Sign out first: `When I sign out of the budget server`.' });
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
When(/^(?:I |we )*open the budget file "([^"]*)"$/, async function (name) {
  const page = this.page;
  const grid = await h.filesList(this);
  const names = await h.fileNames(grid);
  const i = names.findIndex((n) => h.same(n, name));
  if (i < 0) throw failure(page, `The budget files list has no file "${name}".`, { found: `the files ${h.listed(names)}`, hint: 'Use the name the list shows, or start one: `When I start a new budget file "…"`.' });
  await h.press(this, grid.getByRole('row').nth(i), name);
  try {
    await page.getByTestId('budget-table').waitFor({ state: 'visible', timeout: waitBudget(this, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, `The budget file "${name}" did not open.`, { hint: 'A large budget opens slowly on a slow machine: raise worldParameters.timeouts.page (WEBSHIP_WAIT_PAGE).' });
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
When(/^(?:I |we )*start a new budget file "([^"]*)"$/, async function (name) {
  const page = this.page;
  if (!this.budgetFilesBefore) this.budgetFilesBefore = new Set((await h.serverFiles(this)).map((f) => f.fileId));
  this.budgetFilesMade = (this.budgetFilesMade || 0) + 1;
  const start = page.getByRole('button', { name: 'Start budgeting' });
  const grid = page.getByRole('grid', { name: 'Budget files' });
  // A server with no file shows the first-run welcome; one with files shows their list (or an open budget).
  await start.or(grid).or(page.getByTestId('budget-name')).first().waitFor({ state: 'visible', timeout: waitBudget(this, 'page') });
  if (await start.isVisible()) await h.press(this, start, 'Start budgeting');
  else {
    await h.filesList(this);
    await h.press(this, page.getByRole('button', { name: 'Create new file' }), 'Create new file');
  }
  try {
    await page.getByTestId('budget-table').waitFor({ state: 'visible', timeout: waitBudget(this, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, 'The new budget file did not open.', { hint: 'Raise worldParameters.timeouts.page (WEBSHIP_WAIT_PAGE) on a slow machine.' });
  }
  await h.closeWelcome(this);
  // Name it: the budget menu's "Rename budget" turns the name into a box.
  await h.press(this, page.getByTestId('budget-name'), 'the budget menu');
  await h.press(this, page.getByRole('menu').getByRole('button', { name: 'Rename budget' }), 'Rename budget');
  // The name turns into a box that has the focus (the sidebar's name goes away while it is edited).
  await h.typeInto(this, page.locator('input:focus'), name, 'Enter', { name: 'the budget name', expect: false });
  const named = page.getByTestId('budget-name')
    .filter({ hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) })
    .filter({ hasNot: page.locator('input') });
  try {
    await named.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, `The new budget file was not named "${name}".`, { found: `the sidebar says "${h.clean(await page.getByTestId('budget-name').innerText().catch(() => ''))}"`, hint: 'The budget menu at the top of the sidebar has "Rename budget".' });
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
  if (!h.same(shown, name)) throw failure(this.page, `The open budget file is "${shown}", not "${name}".`, { hint: 'Open it first: `When I open the budget file "…"`.' });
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
  if (how === 'show' && !shown) throw failure(this.page, `The budget files list does not show "${name}".`, { found: `the files ${h.listed(names)}`, hint: 'Use the name the list shows, letter case aside.' });
  if (how === 'not show' && shown) throw failure(this.page, `The budget files list shows "${name}".`, { found: `the files ${h.listed(names)}`, hint: 'A file made by a scenario is deleted after it.' });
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
When(/^(?:I |we )*go back to the budget files list$/, async function () {
  await h.budgetOpen(this);
  await h.filesList(this);
});

module.exports = { signIn };
