'use strict';

// The pages of the open budget and the reports and settings: moving between the pages (the sidebar's Budget,
// Reports, Schedules and Settings, and the sections of Settings: General, Payees, Tags, Rules, Bank Sync, Advanced,
// Experimental), the cards of the reports page and a report, and the formatting settings.

const { When, Then } = require('@cucumber/cucumber');
const { eventually, ifShown, pageTextLocator } = require('webship-js/tests/step-definitions/webship');
const h = require('./actual-budget-helpers');

const { failure, isTimeout, waitBudget } = h;

const esc = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SIDEBAR = ['Budget', 'Reports', 'Schedules', 'Settings'];
const SECTIONS = ['General', 'Payees', 'Tags', 'Rules', 'Bank Sync', 'Advanced', 'Experimental'];

/** Opens a page of the open budget: a page of the sidebar, or a section of Settings. */
async function goTo(world, name) {
  await h.budgetOpen(world);
  const page = world.page;
  const sidebar = SIDEBAR.find((n) => h.same(n, name));
  const section = SECTIONS.find((n) => h.same(n, name));
  if (!sidebar && !section) throw failure(page, `The app has no page "${name}".`, { found: `the pages ${h.listed(SIDEBAR.concat(SECTIONS))}`, hint: 'Name one of those pages.' });
  if (sidebar) {
    await h.press(world, page.getByRole('link', { name: sidebar, exact: true }), sidebar);
  } else {
    const settingsNav = page.getByRole('navigation', { name: 'Settings' });
    if (!(await settingsNav.count())) await h.press(world, page.getByRole('link', { name: 'Settings', exact: true }), 'Settings');
    await h.press(world, settingsNav.getByRole('link', { name: section, exact: true }), section);
  }
  const ready = {
    Budget: () => page.getByTestId('budget-table'),
    Reports: () => page.getByRole('heading', { name: 'Net Worth' }),
    Schedules: () => page.getByRole('button', { name: 'Add new schedule' }),
    Settings: () => page.getByRole('navigation', { name: 'Settings' }),
  }[sidebar] || (() => page.getByRole('heading', { level: 1, name: section }));
  try {
    await ready().first().waitFor({ state: 'visible', timeout: waitBudget(world, 'page') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, `The "${name}" page did not open.`, { hint: 'The sidebar has Budget, Reports, Schedules and Settings; Settings has the sections.' });
  }
}

/**
 * Opens a page of the open budget: Budget, Reports, Schedules or Settings (the sidebar), or a section of Settings
 * (General, Payees, Tags, Rules, Bank Sync, Advanced, Experimental).
 *
 * Example #1: When I switch to the "Reports" page
 * Example #2: And I switch to the "Budget" page
 * Example #3: When we switch to the "Schedules" page
 * Example #4: When I switch to the "Payees" page
 * Example #5: And we switch to the "Rules" page
 */
When(/^(?:I |we )*switch to the "([^"]*)" page$/, async function (name) {
  await goTo(this, name);
});

/** The cards of the reports page: [{ title, text }]. */
async function cards(world) {
  const page = world.page;
  if (!(await page.getByRole('heading', { name: 'Net Worth' }).count())) await goTo(world, 'Reports');
  // The cards fill in after the page shows.
  await page.getByRole('heading', { level: 2 }).first().waitFor({ state: 'visible', timeout: waitBudget(world, 'step') });
  await world.smartSettle();
  return page.getByRole('heading', { level: 2 }).evaluateAll((hs) => hs.map((hd) => {
    let card = hd.parentElement;
    while (card && card.getAttribute('role') !== 'button' && card.tagName !== 'BUTTON' && card.parentElement) card = card.parentElement;
    return { title: hd.textContent.trim(), text: (card || hd).innerText.replace(/\s+/g, ' ').trim() };
  }));
}

/**
 * Checks that the reports page (the dashboard) shows a card, by its title.
 *
 * Example #1: Then the reports page should show the "Net Worth" card
 * Example #2: And the reports page should show the "Cash Flow" card
 * Example #3: Then the reports page should show the "Budget Overview" card
 * Example #4: But the reports page should show the "Total Income (YTD)" card
 * Example #5: And the reports page should show the "This Month" card
 */
Then(/^the reports page should show the "([^"]*)" card$/, async function (title) {
  const all = await cards(this);
  if (!all.some((c) => h.same(c.title, title))) throw failure(this.page, `The reports page shows no "${title}" card.`, { found: `the cards ${h.listed(all.map((c) => c.title))}`, hint: 'Use the title of a card as the reports page shows it.' });
});

/**
 * Checks a value a card of the reports page shows (the amount of the "Net Worth" card, the change of "Cash Flow").
 *
 * Example #1: Then the "Net Worth" report card should show "24,267.30"
 * Example #2: And the "Cash Flow" report card should show "+1,661.30"
 * Example #3: Then the "Net Worth" report card should show "9,500.00"
 * Example #4: But the "Total Income (YTD)" report card should show "3,200.00"
 * Example #5: And the "Net Worth" report card should show "1,000.00"
 */
Then(/^the "([^"]*)" report card should show "([^"]*)"$/, async function (title, value) {
  const page = this.page;
  await cards(this);
  const card = page.getByRole('button')
    .filter({ has: page.getByRole('heading', { level: 2, name: title, exact: true }) })
    .filter({ hasText: value });
  try {
    await card.first().waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const all = await cards(this);
    const shown = all.find((c) => h.same(c.title, title));
    if (!shown) throw failure(page, `The reports page shows no "${title}" card.`, { found: `the cards ${h.listed(all.map((c) => c.title))}`, hint: 'Use the title of a card as the reports page shows it.' });
    throw failure(page, `The "${title}" card does not show "${value}".`, { found: `"${h.excerpt(shown.text, 200)}"`, hint: 'Amounts show in the budget\'s number format, such as "1,000.00".' });
  }
});

/**
 * Opens a report from its card on the reports page, and waits for the report.
 *
 * Example #1: When I open the "Net Worth" report from its card
 * Example #2: And I open the "Cash Flow" report from its card
 * Example #3: When we open the "Net Worth" report from its card
 * Example #4: Given I open the "Cash Flow" report from its card
 * Example #5: When we open the "Cash Flow" report from its card
 */
When(/^(?:I |we )*open the "([^"]*)" report from its card$/, async function (title) {
  const page = this.page;
  const all = await cards(this);
  if (!all.some((c) => h.same(c.title, title))) throw failure(page, `The reports page shows no "${title}" card.`, { found: `the cards ${h.listed(all.map((c) => c.title))}`, hint: 'Use the title of a card as the reports page shows it.' });
  await h.press(this, page.getByRole('heading', { level: 2, name: title, exact: true }).first(), title);
  try {
    await page.waitForURL((u) => /\/reports\/./.test(u.pathname), { timeout: waitBudget(this, 'page') });
    await page.getByRole('button', { name: 'Back' }).first().waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(page, `The "${title}" report did not open.`, { hint: 'A card opens its report when its title is clicked.' });
  }
});

/**
 * Checks a text the open report shows (its totals and its labels: "Net worth:", "Income:", an amount).
 *
 * Example #1: Then the report should show "Net worth:"
 * Example #2: And the report should show "Income:"
 * Example #3: Then the report should show "24,267.30"
 * Example #4: But the report should show "Expenses:"
 * Example #5: And the report should show "Transfers:"
 */
Then(/^the report should show "([^"]*)"$/, async function (text) {
  const page = this.page;
  if (!/\/reports\/./.test(new URL(page.url()).pathname)) throw failure(page, 'No report is open.', { hint: 'Open one first: `When I open the "Net Worth" report from its card`.' });
  try {
    await pageTextLocator(page, h.clean(text)).waitFor({ state: 'attached', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const body = h.clean(await page.locator('main, body').first().innerText().catch(() => ''));
    throw failure(page, `The report does not show "${text}".`, { found: `"${h.excerpt(body, 300)}"`, hint: 'Use a label or an amount as the report shows it.' });
  }
});

const FORMATS = ['Number format', 'Date format', 'First day of the week'];

/** The button of a formatting setting (it shows the value chosen). */
async function formatButton(world, setting) {
  const name = FORMATS.find((f) => h.same(f, setting));
  if (!name) throw failure(world.page, `There is no setting "${setting}" these steps set.`, { found: `the settings ${h.listed(FORMATS)}`, hint: 'Name one of those settings.' });
  await goTo(world, 'General');
  // The app gives the setting's button no name of its own: it is the button after the setting's label.
  const button = world.page.locator(`xpath=//*[normalize-space(text())="${name}"]/following::button[1]`).first();
  await button.waitFor({ state: 'visible', timeout: waitBudget(world, 'step') });
  return button;
}

/**
 * Sets a formatting setting of the budget (Settings, General, "Formatting"): the number format, the date format,
 * the first day of the week, by the choice its menu shows.
 *
 * Example #1: When I choose "1.000,33" for the formatting option "Number format"
 * Example #2: And I choose "DD/MM/YYYY" for the formatting option "Date format"
 * Example #3: When we choose "Monday" for the formatting option "First day of the week"
 * Example #4: When I choose "1,000.33" for the formatting option "Number format"
 * Example #5: Given we choose "YYYY-MM-DD" for the formatting option "Date format"
 */
When(/^(?:I |we )*choose "([^"]*)" for the formatting option "([^"]*)"$/, async function (value, setting) {
  const button = await formatButton(this, setting);
  if (h.same(await button.innerText(), value)) return;
  await h.press(this, button, setting);
  const menu = this.page.getByRole('menu').last();
  const choice = menu.getByRole('button', { name: value, exact: true });
  try {
    await choice.waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    const offered = await menu.getByRole('button').allInnerTexts().catch(() => []);
    await this.page.keyboard.press('Escape');
    throw failure(this.page, `The "${setting}" setting offers no "${value}".`, { found: `the choices ${h.listed(offered)}`, hint: 'Use a choice as its menu shows it.' });
  }
  await h.press(this, choice, value);
  try {
    await button.filter({ hasText: new RegExp(`^\\s*${esc(value)}\\s*$`) }).waitFor({ state: 'visible', timeout: waitBudget(this, 'step') });
  } catch (err) {
    if (!isTimeout(err)) throw err;
    throw failure(this.page, `The "${setting}" setting did not become "${value}".`, { found: `"${h.clean(await button.innerText().catch(() => ''))}"`, hint: 'Settings, General, Formatting.' });
  }
});

/**
 * Checks the value of a formatting setting (Settings, General).
 *
 * Example #1: Then the formatting option "Number format" should be "1.000,33"
 * Example #2: And the formatting option "Date format" should be "MM/DD/YYYY"
 * Example #3: Then the formatting option "First day of the week" should be "Sunday"
 * Example #4: But the formatting option "Number format" should be "1,000.33"
 * Example #5: And the formatting option "Date format" should be "DD/MM/YYYY"
 */
Then(/^the formatting option "([^"]*)" should be "([^"]*)"$/, async function (setting, value) {
  const button = await formatButton(this, setting);
  const shown = h.clean(await button.innerText());
  if (!h.same(shown, value)) throw failure(this.page, `The "${setting}" setting is "${shown}", not "${value}".`, { hint: `Set it first: \`When I choose "${value}" for the formatting option "${setting}"\`.` });
});

/**
 * Checks that the settings show a section, by its heading (Settings, General: "About", "Themes", "Formatting",
 * "Language"; Advanced: "Budget type", "Encryption", "Export").
 *
 * Example #1: Then the settings should show the "Formatting" section
 * Example #2: And the settings should show the "Themes" section
 * Example #3: Then the settings should show the "About" section
 * Example #4: But the settings should show the "Language" section
 * Example #5: And the settings should show the "Sidebar" section
 */
Then(/^the settings should show the "([^"]*)" section$/, async function (title) {
  const page = this.page;
  if (!(await ifShown(page.getByRole('navigation', { name: 'Settings' }), this))) await goTo(this, 'General');
  const headings = page.getByRole('heading', { level: 2 });
  await eventually(this, () => headings.allInnerTexts(), (all) => all.some((t) => h.same(t, title)), {
    message: `The settings show no "${title}" section.`,
    found: (all) => `the sections ${h.listed(all)}`,
    hint: 'Open another settings page: `When I switch to the "Advanced" page`.',
  });
});

module.exports = { goTo };
