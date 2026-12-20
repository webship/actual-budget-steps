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

const { friendly } = require('webship-js/tests/step-definitions/webship');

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

/** How long a step waits for the app (milliseconds): worldParameters.budgetApp.wait seconds, 30 by default. */
function waitFor(world) {
  const s = (world.parameters && world.parameters.budgetApp) || {};
  return Number(s.wait || 30) * 1000;
}

/** The address of the app (the launch URL), with a path. */
function appUrl(world, p = '/') {
  const base = String((world.parameters && world.parameters.launchUrl) || process.env.LAUNCH_URL || '').replace(/\/+$/, '');
  return `${base}${p.startsWith('/') ? '' : '/'}${p}`;
}

/** An account of worldParameters.users, by its handle: { password }. Fails with the handles there are. */
function account(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  if (users[handle]) return users[handle];
  throw friendly({
    message: `There is no account "${handle}" in worldParameters.users.`,
    hint: `The accounts are ${listed(Object.keys(users))}. The server has one password; each handle names who uses it (cucumber.js, BUDGET_<HANDLE>_PASSWORD).`,
  });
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

/**
 * Clicks a button the way a person does. The app's buttons re-render as they take focus: when a real click keeps
 * missing a button that is there, it is clicked in one browser task instead, as the app's own tests do.
 */
async function press(locator) {
  const target = locator.first();
  await target.waitFor({ state: 'visible' });
  try {
    await target.click({ timeout: 5000 });
  } catch (err) {
    if (!(await target.count())) throw err;
    await target.evaluate((el) => el.click());
  }
}

/** Types into an input the way a person does: selects what is there, types, and leaves it with Tab. */
async function typeInto(world, input, value, leave = 'Tab') {
  await input.waitFor({ state: 'visible' });
  if (await input.inputValue().catch(() => '')) await input.selectText();
  await input.pressSequentially(String(value));
  if (leave) await world.page.keyboard.press(leave);
}

/** Waits until the sign-in is over: the files list, the first-run welcome or an open budget shows. */
async function signedIn(world) {
  const page = world.page;
  try {
    await page.waitForFunction(() => {
      if (/\/(login|bootstrap)\b/.test(location.pathname)) return false;
      return Boolean(document.querySelector('[role=grid][aria-label="Budget files"]')
        || [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Start budgeting')
        || document.querySelector('[data-testid=budget-name]'));
    }, null, { timeout: waitFor(world) });
  } catch (err) {
    const message = clean(await page.locator('form, [role=main], body').first().innerText().catch(() => ''));
    if (/too-many-requests/i.test(message)) {
      throw friendly({ message: 'The server refused the sign-in: too many requests.', cause: err, hint: 'After five wrong passwords from one address the server refuses every sign-in from it for 15 minutes. Wait, and run the scenarios with a wrong password (@refused-sign-in) less often.' });
    }
    throw friendly({ message: 'The app did not open after signing in.', cause: err, hint: `The browser is at ${page.url()}. The page says: ${message.slice(0, 200)}` });
  }
}

/** The first-run welcome notice ("Welcome to …! Take the tour") covers the bottom right corner: a person closes it. */
async function closeWelcome(world) {
  const notice = world.page.getByRole('alert').filter({ hasText: 'Take the tour' });
  if (await notice.count()) await press(notice.getByRole('button', { name: 'Close' }));
}

/** Waits until a budget is open (its name in the sidebar). */
async function budgetOpen(world) {
  try {
    await world.page.getByTestId('budget-name').waitFor({ state: 'visible', timeout: waitFor(world) });
  } catch (err) {
    throw friendly({ message: 'No budget is open.', cause: err, hint: `Open one first: \`When I open the budget file "…"\` or \`When I start a new budget file "…"\`. The browser is at ${world.page.url()}.` });
  }
}

/** The budget files list (opens it through the budget menu's "Switch file" when a budget is open). */
async function filesList(world) {
  const page = world.page;
  const grid = page.getByRole('grid', { name: 'Budget files' });
  if (!(await grid.count()) && (await page.getByTestId('budget-name').count())) {
    await press(page.getByTestId('budget-name'));
    await press(page.getByRole('menu').getByRole('button', { name: 'Switch file' }));
  }
  try {
    await grid.waitFor({ state: 'visible', timeout: waitFor(world) });
  } catch (err) {
    const welcome = await page.getByRole('button', { name: 'Start budgeting' }).count();
    throw friendly({
      message: 'The budget files list is not shown.',
      cause: err,
      hint: welcome ? 'The server holds no budget file yet: the first-run welcome shows instead.' : `Sign in first (\`When I sign in to the budget server as "administrator"\`). The browser is at ${page.url()}.`,
    });
  }
  // The list fills in from the server a moment after it shows.
  await page.waitForFunction(() => document.querySelectorAll('[role=grid][aria-label="Budget files"] [role=row]').length > 0, null, { timeout: waitFor(world) }).catch(() => {});
  return grid;
}

/** The names of the files in the list. */
async function fileNames(grid) {
  return grid.getByRole('row').evaluateAll((rows) => rows.map((r) => (r.getAttribute('aria-label') || r.textContent || '').trim()));
}

/** A link of the sidebar's account list: { name, balance, link }; null when not there. */
async function sidebarAccount(world, name) {
  const nav = world.page.getByRole('navigation', { name: 'Sidebar' });
  const scope = (await nav.count()) ? nav : world.page;
  const links = scope.locator('a[href^="/accounts/"]');
  const all = await links.evaluateAll((els) => els.map((a) => ({ href: a.getAttribute('href'), text: a.innerText.replace(/\s+/g, ' ').trim() })));
  const hit = all.findIndex((l) => l.text.toLowerCase().startsWith(clean(name).toLowerCase() + ' ') || same(l.text, name));
  if (hit < 0) return { found: null, names: all.map((l) => l.text) };
  const text = all[hit].text;
  return { found: { link: links.nth(hit), balance: clean(text.slice(clean(name).length)), href: all[hit].href }, names: all.map((l) => l.text) };
}

/** Shows the closed accounts in the sidebar ("Closed accounts…"), when there are any. */
async function showClosedAccounts(world) {
  const button = world.page.getByRole('button', { name: /^Closed accounts/ });
  if ((await button.count()) && /…|\.\.\./.test(await button.first().innerText())) await press(button);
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
  friendly, clean, same, listed, cents, sameAmount,
  waitFor, appUrl, account,
  serverFiles, deleteServerFile, serverToken,
  press, typeInto, signedIn, closeWelcome, budgetOpen, filesList, fileNames, sidebarAccount, showClosedAccounts,
  selectedMonth, monthOf,
};
