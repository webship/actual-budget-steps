'use strict';

// The pages of the open budget and the reports and settings: moving between the pages (the sidebar's Budget,
// Reports, Schedules and Settings, and the sections of Settings: General, Payees, Tags, Rules, Bank Sync, Advanced,
// Experimental), the cards of the reports page and a report, and the formatting settings.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./actual-budget-helpers');

const { friendly } = h;

const SIDEBAR = ['Budget', 'Reports', 'Schedules', 'Settings'];
const SECTIONS = ['General', 'Payees', 'Tags', 'Rules', 'Bank Sync', 'Advanced', 'Experimental'];

/** Opens a page of the open budget: a page of the sidebar, or a section of Settings. */
async function goTo(world, name) {
  await h.budgetOpen(world);
  const page = world.page;
  const sidebar = SIDEBAR.find((n) => h.same(n, name));
  const section = SECTIONS.find((n) => h.same(n, name));
  if (!sidebar && !section) throw friendly({ message: `The app has no page "${name}".`, hint: `The pages are ${h.listed(SIDEBAR.concat(SECTIONS))}.` });
  if (sidebar) {
    await h.press(page.getByRole('navigation', { name: 'Sidebar' }).getByRole('link', { name: sidebar, exact: true }).or(page.getByRole('link', { name: sidebar, exact: true })));
  } else {
    const settingsNav = page.getByRole('navigation', { name: 'Settings' });
    if (!(await settingsNav.count())) await h.press(page.getByRole('link', { name: 'Settings', exact: true }));
    await h.press(page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: section, exact: true }));
  }
  const ready = {
    Budget: () => page.getByTestId('budget-table'),
    Reports: () => page.getByRole('heading', { name: 'Net Worth' }),
    Schedules: () => page.getByRole('button', { name: 'Add new schedule' }),
    Settings: () => page.getByRole('navigation', { name: 'Settings' }),
  }[sidebar] || (() => page.getByRole('heading', { level: 1, name: section }));
  try {
    await ready().first().waitFor({ state: 'visible', timeout: h.waitFor(world) });
  } catch (err) {
    throw friendly({ message: `The "${name}" page did not open.`, cause: err, hint: `The browser is at ${page.url()}.` });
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
When(/^(?:I|we) switch to the "([^"]*)" page$/, async function (name) {
  await goTo(this, name);
});

/** The cards of the reports page: [{ title, text }]. */
async function cards(world) {
  const page = world.page;
  if (!(await page.getByRole('heading', { name: 'Net Worth' }).count())) await goTo(world, 'Reports');
  await page.waitForTimeout(300);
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
  if (!all.some((c) => h.same(c.title, title))) throw friendly({ message: `The reports page shows no "${title}" card.`, hint: `It shows ${h.listed(all.map((c) => c.title))}.` });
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
  let card;
  const deadline = Date.now() + h.waitFor(this) / 2;
  do {
    card = (await cards(this)).find((c) => h.same(c.title, title));
    if (card && h.clean(card.text).includes(h.clean(value))) return;
    await this.page.waitForTimeout(300);
  } while (Date.now() < deadline);
  if (!card) throw friendly({ message: `The reports page shows no "${title}" card.`, hint: `It shows ${h.listed((await cards(this)).map((c) => c.title))}.` });
  throw friendly({ message: `The "${title}" card does not show "${value}".`, hint: `It says: ${card.text.slice(0, 200)}` });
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
When(/^(?:I|we) open the "([^"]*)" report from its card$/, async function (title) {
  const page = this.page;
  const all = await cards(this);
  if (!all.some((c) => h.same(c.title, title))) throw friendly({ message: `The reports page shows no "${title}" card.`, hint: `It shows ${h.listed(all.map((c) => c.title))}.` });
  const heading = page.getByRole('heading', { level: 2, name: title, exact: true }).first();
  await heading.click();
  try {
    await page.waitForURL((u) => /\/reports\/./.test(u.pathname), { timeout: h.waitFor(this) });
    await page.getByRole('button', { name: 'Back' }).first().waitFor({ state: 'visible', timeout: h.waitFor(this) });
  } catch (err) {
    throw friendly({ message: `The "${title}" report did not open.`, cause: err, hint: `The browser is at ${page.url()}.` });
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
  if (!/\/reports\/./.test(new URL(page.url()).pathname)) throw friendly({ message: 'No report is open.', hint: 'Open one first: `When I open the "Net Worth" report from its card`.' });
  const deadline = Date.now() + h.waitFor(this) / 2;
  let body = '';
  do {
    body = h.clean(await page.locator('main, body').first().innerText());
    if (body.toLowerCase().includes(h.clean(text).toLowerCase())) return;
    await page.waitForTimeout(300);
  } while (Date.now() < deadline);
  throw friendly({ message: `The report does not show "${text}".`, hint: `It says: ${body.slice(0, 300)}` });
});

const FORMATS = ['Number format', 'Date format', 'First day of the week'];

/** The button of a formatting setting (it shows the value chosen). */
async function formatButton(world, setting) {
  const name = FORMATS.find((f) => h.same(f, setting));
  if (!name) throw friendly({ message: `There is no setting "${setting}" these steps set.`, hint: `They set ${h.listed(FORMATS)}.` });
  await goTo(world, 'General');
  const button = world.page.locator(`xpath=//*[normalize-space(text())="${name}"]/following::button[1]`).first();
  await button.waitFor({ state: 'visible', timeout: h.waitFor(world) });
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
When(/^(?:I|we) choose "([^"]*)" for the formatting option "([^"]*)"$/, async function (value, setting) {
  const button = await formatButton(this, setting);
  if (h.same(await button.innerText(), value)) return;
  await h.press(button);
  const choice = this.page.getByRole('menu').last().getByRole('button', { name: value, exact: true });
  if (!(await choice.count())) {
    const offered = await this.page.getByRole('menu').last().getByRole('button').allInnerTexts();
    await this.page.keyboard.press('Escape');
    throw friendly({ message: `The "${setting}" setting offers no "${value}".`, hint: `It offers ${h.listed(offered)}.` });
  }
  await h.press(choice);
  await this.page.waitForFunction(([el, v]) => el.textContent.trim() === v, [await button.elementHandle(), value], { timeout: h.waitFor(this) }).catch(() => {});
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
  if (!h.same(shown, value)) throw friendly({ message: `The "${setting}" setting is "${shown}", not "${value}".`, hint: 'Settings, General, Formatting.' });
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
  if (!(await page.getByRole('navigation', { name: 'Settings' }).count())) await goTo(this, 'General');
  const headings = await page.getByRole('heading', { level: 2 }).allInnerTexts();
  if (!headings.some((t) => h.same(t, title))) throw friendly({ message: `The settings show no "${title}" section.`, hint: `This settings page shows ${h.listed(headings)}; open another with \`When I switch to the "Advanced" page\`.` });
});

module.exports = { goTo };
