'use strict';

// Shared helpers of the budgeting app steps. Not a step file: it registers no step definitions and no hooks.
//
// The app is a single-page app that keeps the open budget in the browser and syncs it with its server. The steps
// find things the way a person does (roles, labels, visible text) and use the app's own test hooks
// (`data-testid`, the same ones its own browser tests use) where the markup has nothing better:
//
//   - signed in: the sign-in page (a "Password" box and a "Sign in" button) has gone, and the budget files list
//     (the "Budget files" grid), the first-run welcome ("Start budgeting") or an open budget is shown;
//   - a budget is open when its budget table (`budget-table`), an account's transactions (`transaction-table`) or
//     another page of it shows, with the budget's name in the sidebar (`budget-name`);
//   - amounts are compared as numbers ("1500" and "1,500.00" are the same amount), in the number format the
//     budget shows.

const {
  friendly, failure, isTimeout, excerpt, waitBudget, clickLocator, typeLocator, ifShown, resolveUser,
} = require('webship-js/tests/step-definitions/webship');

// ---------------------------------------------------------------------------
// Text and amounts
// ---------------------------------------------------------------------------

/** White space collapsed, trimmed. */
function clean(text) {
  return String(text === null || text === undefined ? '' : text).replace(/[​  ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The same text for a person: letter case and white space aside. */
function same(a, b) {
  return clean(a).toLowerCase() === clean(b).toLowerCase();
}

/** A list for a failure message: "a", "b" and "c", or (none). */
function listed(list) {
  const all = (list || []).map((i) => `"${clean(i)}"`);
  if (!all.length) return '(none)';
  return all.length > 15 ? `${all.slice(0, 15).join(', ')} and ${all.length - 15} more` : all.join(', ');
}

/** An amount as a number of cents, from "1,500.00", "-42.75", "1500", "1.500,00" or "(none)"; null if none. */
function cents(text) {
  let t = clean(text).replace(/\s/g, '');
  if (!t || !/\d/.test(t)) return null;
  const negative = /^-|^\(.*\)$|-$/.test(t);
  t = t.replace(/[^\d.,']/g, '');
  // The last "." or "," followed by one or two digits is the decimal mark; every other mark groups thousands.
  const m = /^(.*?)[.,](\d{1,2})$/.exec(t);
  const whole = (m ? m[1] : t).replace(/[.,']/g, '');
  const fraction = m ? m[2].padEnd(2, '0') : '00';
  const value = Number(whole || '0') * 100 + Number(fraction);
  return negative ? -value : value;
}

/** Whether a shown amount is the amount a step names. */
function sameAmount(shown, wanted) {
  if (same(shown, wanted)) return true;
  const a = cents(shown);
  const b = cents(wanted);
  return a !== null && b !== null && a === b;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
//
// Every wait length is webship-js's waitBudget(world, kind): `lookup` for an element a step is about to act on,
// `step` for what a step waits to see after an action, `page` for a page or a budget to open
// (worldParameters.timeouts, WEBSHIP_WAIT_LOOKUP / _STEP / _PAGE).

/** The address of the app (the launch URL), with a path. */
function appUrl(world, p = '/') {
  const base = String((world.parameters && world.parameters.launchUrl) || process.env.LAUNCH_URL || '').replace(/\/+$/, '');
  return `${base}${p.startsWith('/') ? '' : '/'}${p}`;
}

/** An account of worldParameters.users, by its handle: { handle, password }. Fails with the handles there are. */
function account(world, handle) {
  return resolveUser(world, handle);
}

/** How long the first-run welcome notice is looked for (ms): worldParameters.budgetApp.notice, 2000 by default. */
function noticeWait(world) {
  const s = (world.parameters && world.parameters.budgetApp) || {};
  return Number(process.env.BUDGET_APP_NOTICE_WAIT || s.notice || 2000);
}

// ---------------------------------------------------------------------------
// The server's own API (sign-in token, budget files): for the cleanup of the files a scenario made
// ---------------------------------------------------------------------------

async function serverCall(world, method, route, body, token) {
  // Playwright's own request context: it takes the site's local certificate (as the browser does), which Node's fetch
  // refuses on a DDEV address.
  const { request } = require('playwright');
  const api = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    const res = await api.fetch(appUrl(world, route), {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { 'x-actual-token': token } : {}) },
      data: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (json.status !== 'ok') throw new Error(`${method} ${route} answered ${res.status()} ${json.reason || ''}`.trim());
    return json.data;
  } finally {
    await api.dispose();
  }
}

/** A token of the server, signed in with the password of the scenario's account (the first handle by default). */
async function serverToken(world) {
  if (world.budgetServerToken) return world.budgetServerToken;
  const handle = world.budgetHandle || Object.keys((world.parameters && world.parameters.users) || {})[0];
  const { password } = account(world, handle);
  const data = await serverCall(world, 'POST', '/account/login', { loginMethod: 'password', password });
  world.budgetServerToken = data.token;
  return data.token;
}

/** The budget files the server holds (not deleted): [{ fileId, name }]. */
async function serverFiles(world) {
  const token = await serverToken(world);
  return (await serverCall(world, 'GET', '/sync/list-user-files', null, token)).filter((f) => !f.deleted);
}

async function deleteServerFile(world, fileId) {
  const token = await serverToken(world);
  await serverCall(world, 'POST', '/sync/delete-user-file', { fileId }, token);
}

// ---------------------------------------------------------------------------
// The app
// ---------------------------------------------------------------------------

/** Clicks a button the way a person does (webship-js's clickLocator: no in-page click; a failure says why). */
async function press(world, locator, name, options = {}) {
  await clickLocator(world.page, locator, name || 'the button', { world, timeout: waitBudget(world, 'step'), ...options });
}

/**
 * Types into a box the way a person does (webship-js's typeLocator): selects what is there, types key by key,
 * leaves it with a key (Tab by default), then checks what the box holds (`expect`; false for a box that goes away).
 */
async function typeInto(world, input, value, leave = 'Tab', options = {}) {
  await typeLocator(world.page, input, String(value), { world, leave, ...options });
}

/** Waits until the sign-in is over: the files list, the first-run welcome or an open budget shows. */
async function signedIn(world) {
  const page = world.page;
  const app = page.getByRole('grid', { name: 'Budget files' })
    .or(page.getByRole('button', { name: 'Start budgeting' }))
    .or(page.getByTestId('budget-name'));
  try {
    await app.first().waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const message = clean(await page.locator('form, [role=main], body').first().innerText().catch(() => ''));
    if (/too-many-requests/i.test(message)) {
      throw failure(page, 'The server refused the sign-in: too many requests.', { found: `"${excerpt(message, 200)}"`, hint: 'After five wrong passwords from one address the server refuses every sign-in from it for 15 minutes. Wait, and run the scenarios with a wrong password (@refused-sign-in) less often.' });
    }
    throw failure(page, 'The app did not open after signing in.', { found: `"${excerpt(message, 200)}"`, hint: 'Check the password of the account in cucumber.js (worldParameters.users).' });
  }
}

/** The first-run welcome notice ("Welcome to …! Take the tour") covers the bottom right corner: a person closes it. */
async function closeWelcome(world) {
  const notice = world.page.getByRole('alert').filter({ hasText: 'Take the tour' });
  // Optional: it shows on some opens only, so it is looked for briefly (worldParameters.budgetApp.notice).
  await ifShown(notice, noticeWait(world), (shown) => press(world, shown.getByRole('button', { name: 'Close' }), 'Close'));
}

/** Waits until a budget is open (its name in the sidebar). */
async function budgetOpen(world) {
  try {
    await world.page.getByTestId('budget-name').waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(world.page, 'No budget is open.', { hint: 'Open one first: `When I open the budget file "…"` or `When I start a new budget file "…"`.' });
  }
}

/** The budget files list (opens it through the budget menu's "Switch file" when a budget is open). */
async function filesList(world) {
  const page = world.page;
  const grid = page.getByRole('grid', { name: 'Budget files' });
  const budgetName = page.getByTestId('budget-name');
  const welcome = page.getByRole('button', { name: 'Start budgeting' });
  try {
    await grid.or(budgetName).or(welcome).first().waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, 'The budget files list is not shown.', { hint: 'Sign in first: `When I sign in to the budget server as "administrator"`.' });
  }
  if (!(await grid.isVisible()) && (await budgetName.isVisible())) {
    await press(world, budgetName, 'the budget menu');
    await press(world, page.getByRole('menu').getByRole('button', { name: 'Switch file' }), 'Switch file');
  }
  try {
    await grid.waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const first = await welcome.isVisible();
    throw failure(page, 'The budget files list is not shown.', {
      found: first ? 'the first-run welcome ("Start budgeting")' : undefined,
      hint: first ? 'The server holds no budget file yet: start one with `When I start a new budget file "…"`.' : 'Sign in first: `When I sign in to the budget server as "administrator"`.',
    });
  }
  // The list fills in from the server a moment after it shows; a server with no file leaves it empty.
  await ifShown(grid.getByRole('row').first(), waitBudget(world, 'step'));
  return grid;
}

/** The names of the files in the list. */
async function fileNames(grid) {
  return grid.getByRole('row').evaluateAll((rows) => rows.map((r) => (r.getAttribute('aria-label') || r.textContent || '').trim()));
}

/** A link of the sidebar's account list: { name, balance, link }; null when not there. */
async function sidebarAccount(world, name) {
  // The sidebar has no landmark of its own: its account links are the page's links to /accounts/….
  const links = world.page.locator('a[href^="/accounts/"]');
  const all = await links.evaluateAll((els) => els.map((a) => ({ href: a.getAttribute('href'), text: a.innerText.replace(/\s+/g, ' ').trim() })));
  const hit = all.findIndex((l) => l.text.toLowerCase().startsWith(clean(name).toLowerCase() + ' ') || same(l.text, name));
  if (hit < 0) return { found: null, names: all.map((l) => l.text) };
  const text = all[hit].text;
  return { found: { link: links.nth(hit), balance: clean(text.slice(clean(name).length)), href: all[hit].href }, names: all.map((l) => l.text) };
}

/** Shows the closed accounts in the sidebar ("Closed accounts…"), when there are any. */
async function showClosedAccounts(world) {
  const button = world.page.getByRole('button', { name: /^Closed accounts/ });
  // Optional: the button shows only when the budget has closed accounts.
  await ifShown(button, world, async (shown) => {
    if (/…|\.\.\./.test(await shown.innerText())) await press(world, shown, 'Closed accounts');
  });
}

/** The month the budget page shows (YYYY-MM), from its month bar. */
async function selectedMonth(world) {
  return world.page.getByTestId('selected-budget-month').first().getAttribute('data-month');
}

/** YYYY-MM of this month, the month before or the month after. */
function monthOf(offset) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

module.exports = {
  friendly, failure, isTimeout, excerpt, waitBudget, clean, same, listed, cents, sameAmount,
  appUrl, account, noticeWait,
  serverFiles, deleteServerFile, serverToken,
  press, typeInto, signedIn, closeWelcome, budgetOpen, filesList, fileNames, sidebarAccount, showClosedAccounts,
  selectedMonth, monthOf,
};
