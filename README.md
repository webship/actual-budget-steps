<p align="center"><img src="https://raw.githubusercontent.com/webship/actual-budget-steps/2.0.x/assets/logo.svg" alt="Actual Budget logo" width="96"></p>

# actual-budget-steps

[![Test](https://github.com/webship/actual-budget-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/actual-budget-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/actual-budget-steps) · [GitHub](https://github.com/webship/actual-budget-steps) · [Issues](https://github.com/webship/actual-budget-steps/issues) · [Releases](https://github.com/webship/actual-budget-steps/releases) · [Docs](https://webship.co/docs/webship-js/2.0.x/actual-budget-step-definitions) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for [Actual Budget](https://actualbudget.org), the open-source personal finance app
(envelope budgeting, local-first, with its own sync server), with [webship-js](https://webship.co/docs/webship-js/2.0.x),
a BDD browser automation harness built on Playwright and Cucumber-js.

- **signing in**: the server password (by the handle of an account of `cucumber.js`), a refused password, signing out;
- **budget files**: the files list of the server, opening a file, starting a new one (taken away after the scenario);
- **accounts**: adding one (on or off budget, with its starting balance), opening one, its balance, the sidebar's
  totals, closing one (moving its balance to another), the closed accounts;
- **transactions**: adding one (date, payee, notes, category, payment, deposit), a split transaction, changing a field,
  categorising, the uncategorised count, cleared and not cleared, importing a bank file (CSV, OFX, QFX, QIF),
  reconciling with the bank's balance (off by an amount, all reconciled, locked);
- **the budget page**: the month shown and the month bar, assigning money to a category, a category's budgeted, spent
  and balance amounts, the amount to budget (or overbudgeted), the rollover of overspending, what carries over to next
  month;
- **categories and groups**: add, rename, remove, listed in a group;
- **payees and rules**: the payees list, renaming a payee, a payee's rules, adding a rule (a condition and an action),
  the rules list, the rule applied to the next transaction;
- **schedules**: adding a monthly bill, the schedules list;
- **reports**: the cards of the reports page (Net Worth, Cash Flow and the others), a card's amount, a report opened
  from its card;
- **settings**: the pages and sections of the app, the formatting options (number format, date format, first day of
  the week), a settings section.

No step phrase names the app, and none is shared with webship-js or any other published pack. A scenario reads
`Given I sign in to the budget server as "administrator"`, `And I open the budget file "Household Sample"`,
`Then the category "Rent" should have "1,200.00" budgeted`.

CI proves the pack on two lanes, on every push and pull request: a DDEV project on the runner (Node.js 24), and the app
on the runner with Node.js alone (Node.js 26). Each lane runs the whole suite twice, compares the server's budget files
and the sample budget before and after, then runs the assertions that must fail. The app is the official sync server
from npm (`@actual-app/sync-server`, which serves the web app too) with a made-up sample budget. See
[The test site](#the-test-site) and [`.github/workflows/test.yml`](.github/workflows/test.yml).

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, curl, python3, and Node.js 24 or later with npm. The app
runs in DDEV's web container.

**1. The site.** The pack's own build script (the one CI runs) makes the site in a generic DDEV project with no
database: the sync server, run by the web container, its password set, and the sample budget "Household Sample". It
takes two to three minutes (the first start installs the server from npm).

```bash
git clone https://github.com/webship/actual-budget-steps.git
SITE_DIR="$PWD/actual-budget-site" actual-budget-steps/.github/scripts/build-ddev-site.sh
```

The app answers at `https://actualbudgetsteps.ddev.site`, with the server password `dD.123123ddd` (the account
`administrator` of [Accounts](#accounts)).

Without containers, `actual-budget-steps/.github/scripts/start-standalone.sh` starts the same app with Node.js on
`http://127.0.0.1:18095` (`start-standalone.sh stop` stops it).

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its budgeting
plugin builds the same app instead, in a sites folder of the workspace: `dev/` here, the one `--with-needs` adds to a
new workspace; `test/`, `sandboxes/` and `demos/` work the same.

```bash
bash core/scripts/plugins.sh --require actual-budget --with-needs
bash core/scripts/plugins.sh --activate actual-budget --with-needs
bash core/scripts/plugins.sh --install actual-budget
bash dev/cmd-actual-budget-project.sh actualbudgetsite --install --add-users
```

That app answers at `https://actualbudgetsite.ddev.site`. Its account is the plugin's: the same `administrator`,
with the workspace's shared password, and the same sample budget.

**2. A test project.**

```bash
mkdir budget-tests && cd budget-tests
npm init -y
npm install --save-dev webship-js @webship-js/actual-budget-steps
npx init-webship-js
```

`npx init-webship-js` writes `cucumber.js`, `playwright.config.ts`, the `tests/` folders with a first feature and the
`npm test` scripts, and installs Chromium. npm may run it already when it installs webship-js; a second run changes
nothing.

**3. `cucumber.js`.** Replace the file with the wiring of the pack:

- the step files of webship-js and of the pack;
- the tags that keep the assertions that must fail out of a normal run;
- the address of the site;
- the account (`I sign in to the budget server as "<handle>"` types its password);
- the browser console noise that is not the app's fault: the app's own check for a newer release at GitHub, which
  GitHub refuses (403) when an address asks too often.

The first lines are the starter's own: a feature named on the command line runs alone.

```javascript
// A feature file or a scenario (file:line) named on the command line runs alone:
// cucumber-js 12 would add it to the paths below, so `paths` is left empty then.
const OPTIONS_WITH_A_VALUE = new Set([
  '-c', '--config', '-f', '--format', '--format-options', '--i18n-keywords',
  '-i', '--import', '-l', '--loader', '--language', '--name', '--order',
  '-p', '--profile', '--parallel', '--plugin', '--plugin-options',
  '-r', '--require', '--require-module', '--retry', '--retry-tag-filter',
  '--shard', '-t', '--tags', '--world-parameters',
]);

function commandLinePaths() {
  if (!/cucumber(-js|\.js)?$/.test(String(process.argv[1] || ''))) return [];
  const args = process.argv.slice(2);
  const paths = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith('-')) {
      if (OPTIONS_WITH_A_VALUE.has(args[i])) i += 1;
    } else {
      paths.push(args[i]);
    }
  }
  return paths;
}

const launchUrl = (process.env.LAUNCH_URL || 'https://actualbudgetsteps.ddev.site').replace(/\/+$/, '');

module.exports = {
  default: {
    requireModule: ['tsx/cjs'],
    require: [
      'node_modules/webship-js/tests/step-definitions/**/*.js',
      'node_modules/@webship-js/actual-budget-steps/tests/step-definitions/**/*.js',
      'tests/step-definitions/**/*.js',
    ],
    paths: commandLinePaths().length ? [] : ['tests/features/**/*.feature'],
    // Work in progress and the assertions that must fail stay out of a normal run.
    tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
    format: ['@cucumber/pretty-formatter', 'json:tests/reports/cucumber_report.json'],
    worldParameters: {
      launchUrl,
      // How long a step waits (milliseconds): an element to act on, what an action shows, a page or a budget to open.
      timeouts: { lookup: 5000, step: 15000, page: 30000 },
      // The app asks GitHub for its newest release on every load (its update notice); GitHub refuses an address
      // that asks too often (403), which is not the app's fault.
      javascript: { mode: 'warn', levels: ['error'], ignore: 'api\\.github\\.com/repos/' },
      // The waits webship-js adds around each page, scenario and step (milliseconds).
      minWaitTime: { page: 3000, before_scenario: 0, after_scenario: 0, before_step: 0, after_step: 0 },
      // The server has one password; a handle names who uses it.
      users: {
        administrator: { password: process.env.BUDGET_PASSWORD || 'dD.123123ddd' },
      },
    },
  },
};
```

On a server of your own, give `BUDGET_PASSWORD` its password (from the environment, never written in the file).

**4. A first feature**, `tests/features/first-run.feature`:

```gherkin
Feature: First run
  Scenario: Sign in and read the sample budget
    Given I sign in to the budget server as "administrator"
    When I open the budget file "Household Sample"
    Then the account "Home Investment" should have a balance of "12,000.00"
    And the category "Rent" should have "1,200.00" budgeted

  Scenario: A new budget file with an account and a transaction
    Given I sign in to the budget server as "administrator"
    And I start a new budget file "First Run"
    When I add the account "Everyday Checking" with a balance of "1,000.00"
    And I add a transaction:
      | payee    | Corner Grocer |
      | category | Food          |
      | payment  | 20.00         |
    Then the account "Everyday Checking" should have a balance of "980.00"
```

**5. Run it.** Set `LAUNCH_URL` to the address of the site: `https://actualbudgetsteps.ddev.site` for the build
script's site, `https://actualbudgetsite.ddev.site` for the Workspace's, `http://127.0.0.1:18095` for the standalone
app.

```bash
LAUNCH_URL=https://actualbudgetsteps.ddev.site npm test
```

A green first run prints every step, then the summary (the starter feature of `npx init-webship-js` and the two
scenarios above, passed) and the HTML report it wrote:

```
3 scenarios (3 passed)
11 steps (11 passed)
```

From there, copy the features of [`tests/features/`](tests/features/). They also ship in the package, under
`node_modules/@webship-js/actual-budget-steps/tests/features/`, with the bank files they import
(`tests/fixtures/bank-statement.csv`, `.ofx` and `.qif`, found there when the project has none of its own), and
together they use every step of the pack. They run on the build script's site, the standalone app and the
Workspace's as they are.

### What the suite tests

The features of this repository run every step of the pack against the app, twice in a row in CI on every change,
then the assertions that must fail:

- **`sign-in-and-files.feature`**: the sign-in opens the files list; a wrong password is refused; the sample budget
  opens and the list comes back; a new budget file is made on the server, and is gone in the next scenario; signing
  out.
- **`accounts.feature`**: the sample budget's accounts, its off-budget total and its closed account; adding an account
  on budget and one off budget, and the totals; closing an account, its balance moved to another.
- **`transactions.feature`**: a payment and a deposit; changing the notes and the payment, categorising, the
  uncategorised count; a split over two categories; importing a CSV, an OFX and a QIF file; reconciling (off by an
  amount, then all reconciled and locked).
- **`budget.feature`**: the sample budget's month (budgeted, spent, the rollover); assigning money, the amount to
  budget, the balance carried to next month; budgeting more than there is; the rollover of overspending; categories
  and groups added, renamed and removed.
- **`payees-rules-schedules.feature`**: the sample budget's payees, rules and schedule; renaming a payee (its
  transactions follow); a rule that categorises the next transaction; a monthly bill on a schedule.
- **`reports-and-settings.feature`**: the reports page and the Net Worth report; the Cash Flow report; a new budget's
  net worth; the settings sections and the number format; another number format, and the amounts it shows.

A suite never changes the server password and never changes the sample budget: what a scenario writes, it writes in a
budget file of its own (`I start a new budget file "…"`), which the pack deletes from the server after the scenario.
The scenario of the refused password carries `@js-off`: the browser logs the refusal as "Failed to load resource",
which is not the app's fault.

Not tested:

- bank sync (it needs an account at a bank data provider) and the OpenID sign-in of several users;
- encryption of a budget file, export and import of a whole budget, the YNAB importers;
- the tracking budget (the steps use the default envelope budget), goal templates, the custom reports editor;
- the mobile layout, tags, the command bar, the keyboard shortcuts.

## Requirements

- Node.js 24 or later
- A webship-js 2.0 test project (webship-js 2.0.22 or later)
- A budget server (`@actual-app/sync-server`; proven on 26.12.0) and the browser able to reach it, over HTTPS or on
  `localhost`/`127.0.0.1`: the app needs a cross-origin isolated page (`SharedArrayBuffer`), so a browser flag such as
  `--disable-web-security` stops it ("Fatal Error").

## Install

```bash
npm install --save-dev webship-js @webship-js/actual-budget-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, and the account, as in
[From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the
[`@webship.co/workspace-actual-budget`](https://webship.co/docs/webship-workspace/1.0.x/plugins/actual-budget) plugin
builds the app and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-actual-budget#install).

## What is included

| File | Covers |
| --- | --- |
| `actual-budget-session.steps.js` | Signing in (by handle, or a password), a refused password, signing out, the sign-in page; the budget files list, opening a file, starting a new one, the open file's name. |
| `actual-budget-accounts.steps.js` | Adding an account (on or off budget), opening one, its balance, the sidebar's totals, closing one, open or closed. |
| `actual-budget-transactions.steps.js` | Adding a transaction and a split one, a transaction listed or not, changing a field, categorising, split parts, cleared, the uncategorised count, reconciling, importing a bank file. |
| `actual-budget-budget.steps.js` | The budget page: the month, assigning money, a category's amounts, the amount to budget, the rollover of overspending; categories and groups. |
| `actual-budget-payees.steps.js` | The payees list, renaming a payee, its rules; adding a rule, the rules list; adding a schedule, the schedules list. |
| `actual-budget-pages.steps.js` | The pages and settings sections, the reports page's cards, a report, the formatting options, a settings section. |
| `actual-budget-defaults.js` | Starts each scenario signed out, and deletes the budget files a scenario made from the server after it. It registers no step. |
| `actual-budget-helpers.js` | Shared plumbing: the app's signals, the files list, the sidebar, amounts compared as numbers, the server's own API for the cleanup. It registers no step. |

Pages and text are webship-js's own steps too (`I am on "/budget"`, `I should see "..."`).

## How the steps find things and wait

- **Roles and labels first, the app's test hooks after.** A step finds a button, a box or a link the way a person does
  (its role and its name); where the markup has nothing better it uses the hooks the app's own browser tests use
  (`data-testid`: `budget-table`, `transaction-table`, `account-name`, `new-transaction`, `close-account-modal`,
  `edit-rule-modal`, `schedule-edit-modal`).
- **The app's own signals.** Signed in when the files list, the first-run welcome or an open budget shows; a budget open
  when its name shows in the sidebar; a dialog done when it is gone; a page moved when the month bar's `data-month`
  changed. A check of an amount reads it again while the app recomputes (webship-js's `eventually`). No fixed sleeps,
  no literal timeouts: every wait length comes from `worldParameters.timeouts`.
- **Typing as a person types.** A box that re-renders as it takes the focus (the add-account dialog, the cells of a
  transaction) is typed into key by key with webship-js's `typeLocator`, which checks the value and says where the text
  went when it lands elsewhere. Clicks go through `clickLocator`; pickers through `chooseOption`.
- **Transactions by their payee**, as a person reads the list: the newest transaction with that payee. Fields are named
  as the columns are: date, payee, notes, category, payment, deposit.
- **Amounts as numbers.** `"1500"`, `"1,500.00"` and, in the "1.000,33" format, `"1.500,00"` are the same amount.
- **The month the page shows.** The budget steps read and change the month of the month bar (this month when the
  budget opens).
- **The first-run notice** ("Welcome to …! Take the tour") covers the bottom right corner of a new browser: opening a
  budget closes it, as a person would.
- **Failures say what was found, the page and a hint.** `The account "Home Investment" does not have a balance of
  11,000.00. Found: the balance 12,000.00`; `The budget lists no category "Yachts". Found: the categories "Groceries",
  "Dining Out", …`.

## Settings

`worldParameters.timeouts` in `cucumber.js`, read by webship-js's `waitBudget()` (milliseconds; each is kept 5 s below
the step timeout, `WEBSHIP_STEP_TIMEOUT`, 45 s):

| Key | Env var | Default | What it does |
| --- | --- | --- | --- |
| `lookup` | `WEBSHIP_WAIT_LOOKUP` | 5000 | How long a step looks for an element it is about to act on. |
| `step` | `WEBSHIP_WAIT_STEP` | 15000 | How long a step waits for what an action shows: a dialog, a line, an amount. |
| `page` | `WEBSHIP_WAIT_PAGE` | 30000 | How long a step waits for a page, the app or a budget to open. |

`worldParameters.budgetApp`:

| Key | Env var | Default | What it does |
| --- | --- | --- | --- |
| `notice` | `BUDGET_APP_NOTICE_WAIT` | 2000 | How long the first-run welcome notice is looked for when a budget opens (milliseconds). |

On a slow machine raise `step` or `page`, never a step's own code.

## Accounts

The budget server has one password (several users need an OpenID provider, not used here). `I sign in to the budget
server as "<handle>"` types the password of an account of `worldParameters.users`:

| Handle | What it is |
| --- | --- |
| `administrator` | the server password, the workspace's shared one (`BUDGET_PASSWORD`, or `BUDGET_ADMINISTRATOR_PASSWORD`, changes it) |

A suite never changes the password. The build script sets it on the server's first-run setup; the Workspace plugin's
builder does the same with `--add-users`.

The server refuses every sign-in from an address for 15 minutes after five wrong passwords from it (a step then fails
with "The server refused the sign-in: too many requests."). The suite has one wrong password, in the scenario tagged
`@refused-sign-in`: to run the suite more than four times in 15 minutes against one server, leave it out
(`CUCUMBER_TAGS='not @wip and not @must-fail and not @refused-sign-in'`). Keep yours few too.

## The test site

| Part | What it is |
| --- | --- |
| `site/package.json` | The app: `@actual-app/sync-server` (the server, which brings the web app `@actual-app/web`) and `@actual-app/api` (the app's API package, for the sample budget). |
| `site/server.js` | Starts the server on a port of its own and puts a small front of the pack's own before it, which serves the web app's files itself, with the server's security headers, and passes everything else to the server. |
| `site/seed.js` | Sets the server password the first time and makes the sample budget "Household Sample" once; `--counts` prints the budget files and the size of the sample budget. |

Why the front: the server limits every address to 500 requests a minute, meant for people. One load of the app asks
for some 200 files, and a suite opens the app in a new browser for every scenario, so the server alone refuses a run
after a few scenarios ("429 Too Many Requests"). The front serves those files; the sign-in, the budget files and the
sync still go to the server, with its limits on signing in as they are. A suite against a server of your own without
such a front runs, but slowly enough to stay under the limit.

The sample budget is made up from start to end (no real bank data), dated around today:

| | |
| --- | --- |
| Accounts | Everyday Checking, Rainy Day Savings, Travel Card (on budget); Home Investment (off budget, 12,000.00); Old Wallet (closed) |
| Categories | Everyday: Groceries, Dining Out, Transport; Home: Rent, Utilities; Fun: Hobbies; Income: Income |
| Payees | Corner Grocer, Harbor Cafe, City Transit, Maple Lettings, Bright Power Co, Example Payroll, Paint and Brush |
| Transactions | this month and the two before it: pay, rent, groceries, power, travel, dining, a hobby |
| Budget | each of those months: Groceries 400.00, Dining Out 60.00 (overspending rolled over), Transport 80.00, Rent 1,200.00, Utilities 150.00, Hobbies 50.00 |
| Rule | City Transit is always "Transport" |
| Schedule | "Monthly rent": 1,200.00 to Maple Lettings from Everyday Checking, every month |

The build script (`.github/scripts/build-ddev-site.sh`) makes a generic DDEV project with no database
(`actualbudgetsteps`, in `SITE_DIR`), runs the app as a daemon of the web container (`.ddev/config.actual-budget.yaml`;
the first start installs it from npm), caps the web container at 1 GB (`MEMORY_LIMIT`), and runs the seed with the
password in a file only its owner reads, removed after. `COUNTS_ONLY=1` prints the budget files and the sample budget's
size (CI compares them before and after the runs).

## Steps

### `actual-budget-session.steps.js` (10)

- `I sign in to the budget server as "administrator"`, `we sign in to the budget server as "administrator"`: signs in to the budget server with the password of an account of cucumber.js (worldParameters.users), and waits for the app: the budget files list, or the first-run welcome when the server holds no file yet.  
- `I sign in to the budget server with the password "not-the-password"`, `we sign in to the budget server with the password "wrong"`: types a password on the sign-in page and sends it, without waiting for the app (a wrong one is refused there).  
- `the sign-in should be refused with "Invalid password"`, `the sign-in should be refused with "invalid"`: checks that the sign-in page refused the password, with the message it shows ("Invalid password").  
- `I sign out of the budget server`, `we sign out of the budget server`: signs out of the budget server (the server menu of the top bar: "Sign out") and waits for the sign-in page.  
- `I should be on the sign-in page of the budget server`, `we should be on the sign-in page of the budget server`: checks that the sign-in page shows (its "Password" box and "Sign in" button): signed out.  
- `I open the budget file "Household Sample"`, `we open the budget file "Family Budget"`: opens a budget file from the budget files list (the list of the server, or "Switch file" of the budget menu when a budget is open) and waits for its budget page.  
- `I start a new budget file "Scratch Budget"`, `we start a new budget file "Trip Planning"`: starts a new, empty budget file on the server ("Create new file", or "Start budgeting" on a server with no file yet) and names it. The file is deleted from the server after the scenario.  
- `the open budget file should be "Household Sample"`, `the open budget file should be "Scratch Budget"`: checks the name of the open budget (the budget menu at the top of the sidebar).  
- `the budget files list should show "Household Sample"`, `the budget files list should not show "Scratch Budget"`: checks the budget files list of the server (opened through "Switch file" when a budget is open).  
- `I go back to the budget files list`, `we go back to the budget files list`: goes back to the budget files list from an open budget (the budget menu's "Switch file").  

### `actual-budget-accounts.steps.js` (6)

- `I add the account "Holiday Fund" with a balance of "250.00"`, `I add the off-budget account "Pension" with a balance of "8,000.00"`: adds an account to the open budget ("Add account", "Create a local account") with its starting balance, and waits for its page. "off-budget" ticks "Off budget" (investments, loans: tracked, not budgeted).  
- `I open the account "Everyday Checking"`, `I open the account "Travel Card"`: opens an account from the sidebar (a closed one from "Closed accounts") and waits for its transactions.  
- `the account "Everyday Checking" should have a balance of "4,239.30"`, `the account "Holiday Fund" should have a balance of "250.00"`: checks the balance of an account, as the sidebar shows it.  
- `the "All accounts" total should be "24,267.30"`, `the "On budget" total should be "12,267.30"`: checks a total of the sidebar: "All accounts", "On budget" or "Off budget".  
- `I close the account "Holiday Fund" moving its balance to "Everyday Checking"`, `I close the account "Old Card"`: closes an account (its menu's "Close account"). An account with money in it moves its balance to another account, named with "moving its balance to".  
- `the account "Old Wallet" should be closed`, `the account "Everyday Checking" should be open`: checks whether an account is closed: listed under "Closed accounts" of the sidebar, or among the open ones.  

### `actual-budget-transactions.steps.js` (14)

- `I add a transaction:`, `we add a transaction:`: adds a transaction to the open account ("Add New"): a table of fields and values (date, payee, notes, category, payment, deposit). A new payee is made as it is typed; the date is today when none is given.  
- `I add a split transaction:`, `we add a split transaction:`: adds a split transaction to the open account: the first line of the table is the transaction (date, payee, notes, payment or deposit), each next line a part of it with its category and amount. The parts must add up to the transaction.  
- `the account should list a transaction:`: checks that the open account lists a transaction with these fields (a table of fields and values; the others may be anything). Amounts are compared as numbers.  
- `the account should not list a transaction with the payee "Corner Grocer"`, `the account should not list a transaction with the payee "Walk Bakery"`: checks that the open account lists no transaction with a payee.  
- `I change the notes of the transaction with the payee "Corner Grocer" to "Weekly shop and milk"`, `I change the payment of the transaction with the payee "Harbor Cafe" to "45.00"`: changes a field of the newest transaction with a payee (date, payee, notes, category, payment or deposit): a click on the cell, the new value typed, Tab to leave it.  
- `I categorise the transaction with the payee "Corner Grocer" as "Groceries"`, `we categorise the transaction with the payee "Walk Florist" as "Hobbies"`: categorises the newest transaction with a payee: picks a category in its category cell.  
- `the transaction with the payee "Corner Grocer" should be split into:`, `the transaction with the payee "Market Stall" should be split into:`: checks the parts of the newest split transaction with a payee: a table of category and payment (or deposit), one line per part, in the order the list shows them.  
- `I mark the transaction with the payee "Corner Grocer" as cleared`, `I mark the transaction with the payee "Harbor Cafe" as not cleared`: marks the newest transaction with a payee as cleared, or not (the ✓ column): a click on its mark.  
- `the transaction with the payee "Corner Grocer" should be cleared`, `the transaction with the payee "Harbor Cafe" should be not cleared`: checks whether the newest transaction with a payee is cleared (the green mark of the ✓ column), not cleared, or reconciled (the lock of a locked reconciliation).  
- `I reconcile the account with a bank balance of "1,095.50"`, `we reconcile the account with a bank balance of "1000"`: starts reconciling the open account with the balance the bank shows ("Reconcile"): the app compares it with the account's cleared balance.  
- `the account should be all reconciled`, `the reconciliation should be off by "-95.50"`: checks the reconciliation: "all reconciled" (the cleared balance matches the bank's), or off by an amount (the cleared balance needs that much to match).  
- `I lock the reconciled transactions`, `I exit the reconciliation`: ends the reconciliation: "Lock transactions" when all is reconciled (the cleared transactions are locked), or "Exit reconciliation" to leave it as it is.  
- `I import the file "tests/fixtures/bank-statement.csv" into the account`, `I import the file "tests/fixtures/bank-statement.ofx" into the account`: imports a file of the bank into the open account ("Import": CSV, OFX, QFX or QIF), with the import dialog's own reading of it, and checks how many transactions it offered when a number is given.  
- `the budget should report 2 uncategorized transactions`, `the budget should report 1 uncategorized transaction`: checks the count of uncategorised transactions the top bar reports ("2 uncategorized transactions"), or that it reports none.  

### `actual-budget-budget.steps.js` (12)

- `I budget "300.00" for the category "Groceries"`, `I budget "60" for the category "Dining Out"`: assigns money to a category in the month the budget page shows: its "Budgeted" cell, the amount typed, Enter.  
- `the category "Groceries" should have "400.00" budgeted`, `the category "Groceries" should have "-150.55" spent`: checks the budgeted, spent or balance amount of a category in the month the budget page shows.  
- `the amount to budget should be "0.00"`, `the amount to budget should be "1,450.00"`: checks the amount left to budget in the month the budget page shows ("To Budget"); a negative amount is the month's "Overbudgeted" amount.  
- `I go to the next month of the budget`, `I go to the previous month of the budget`: moves the budget page to the next or the previous month (the arrows of the month bar), or back to this month.  
- `the budget should show this month`, `the budget should show next month`: checks the month the budget page shows: this month, next month or last month (counted from today), or a month written YYYY-MM.  
- `I turn on the overspending rollover of the category "Dining Out"`, `I turn off the overspending rollover of the category "Dining Out"`: turns the rollover of a category's overspending on or off in the month the page shows (the balance menu's "Rollover overspending" / "Remove overspending rollover"): with it on, an overspent balance carries over to next month instead of coming out of next month's amount to budget.  
- `the category "Dining Out" should roll over overspending`, `the category "Groceries" should not roll over overspending`: checks whether a category rolls its overspending over in the month the page shows (its balance menu offers to remove the rollover when it is on).  
- `I add the category group "Hobbies"`, `we add the category group "Pets"`: adds a category group to the budget ("Add group", its name, Enter).  
- `I add the category "Pets" to the group "Everyday"`, `we add the category "Gym" to the group "Fun"`: adds a category to a category group (the group's "Add category" button, the name, Enter).  
- `I rename the category "Hobbies" to "Crafts"`, `I rename the category group "Fun" to "Leisure"`: renames a category or a category group (its menu's "Rename": right-click on its name).  
- `I remove the category "Paints" from the budget`, `I remove the category group "Hobbies" from the budget`: deletes a category or a category group (its menu's "Delete"). A category with transactions asks where they go: the step stops there, as the choice is the scenario's.  
- `the budget should list the category "Pets" in the group "Everyday"`, `the budget should not list the category "Paints"`: checks that the budget lists a category (in a group, when named), a category group, or not.  

### `actual-budget-payees.steps.js` (7)

- `the payees list should show "Corner Grocer"`, `the payees list should not show "Corner Shop"`: checks the payees list of the budget (Settings, "Payees").  
- `I rename the payee "Corner Shop" to "Corner Grocer"`, `we rename the payee "Harbor Cafe" to "Harbour Cafe"`: renames a payee in the payees list (a click on its name, the new name, Enter). Every transaction of the payee follows.  
- `the payee "City Transit" should have 1 rule`, `the payee "Corner Grocer" should have no rules`: checks how many rules a payee has, as the payees list says ("1 associated rule", or "Create rule" for none).  
- `I add a rule setting the category to "Transport" when the payee is "City Transit"`, `I add a rule setting the category to "Groceries" when the payee contains "Grocer"`: adds a rule (Rules, "Add new rule"): when a field of a transaction matches (one condition), set a field (one action). Fields and operators are the dialog's own words ("payee", "notes", "category", "is", "contains").  
- `the rules list should show a rule "payee is City Transit" that does "set category to Transport"`, `the rules list should show a rule "payee is Maple Lettings" that does "link schedule"`: checks that the rules list shows a rule: its conditions and its actions as the list words them ("payee is City Transit", "set category to Transport"), each part found in the line.  
- `I add a schedule "Gym" paying "35.00" to "Fit Club" from the account "Everyday Checking"`, `we add a schedule "Phone" paying "20.00" to "Example Mobile" from the account "Travel Card"`: adds a schedule (Schedules, "Add new schedule"): its name, its payee, the amount paid and the account it is paid from, repeating every month from today (the dialog's default).  
- `the schedules list should show a schedule:`: checks that the schedules list shows a schedule with these fields (a table of fields and values: name, payee, account, date, status, amount; the others may be anything).  

### `actual-budget-pages.steps.js` (8)

- `I switch to the "Reports" page`, `I switch to the "Budget" page`: opens a page of the open budget: Budget, Reports, Schedules or Settings (the sidebar), or a section of Settings (General, Payees, Tags, Rules, Bank Sync, Advanced, Experimental).  
- `the reports page should show the "Net Worth" card`, `the reports page should show the "Cash Flow" card`: checks that the reports page (the dashboard) shows a card, by its title.  
- `the "Net Worth" report card should show "24,267.30"`, `the "Cash Flow" report card should show "+1,661.30"`: checks a value a card of the reports page shows (the amount of the "Net Worth" card, the change of "Cash Flow").  
- `I open the "Net Worth" report from its card`, `I open the "Cash Flow" report from its card`: opens a report from its card on the reports page, and waits for the report.  
- `the report should show "Net worth:"`, `the report should show "Income:"`: checks a text the open report shows (its totals and its labels: "Net worth:", "Income:", an amount).  
- `I choose "1.000,33" for the formatting option "Number format"`, `I choose "DD/MM/YYYY" for the formatting option "Date format"`: sets a formatting setting of the budget (Settings, General, "Formatting"): the number format, the date format, the first day of the week, by the choice its menu shows.  
- `the formatting option "Number format" should be "1.000,33"`, `the formatting option "Date format" should be "MM/DD/YYYY"`: checks the value of a formatting setting (Settings, General).  
- `the settings should show the "Formatting" section`, `the settings should show the "Themes" section`: checks that the settings show a section, by its heading (Settings, General: "About", "Themes", "Formatting", "Language"; Advanced: "Budget type", "Encryption", "Export").  

## Phrases shared with other packs

None. Every example and feature step of this pack was checked against the step definitions of webship-js 2.0.21 and of
the 108 other step packs on npm (December 2026), both ways: no phrase of one matches a definition of the other. Four
phrasings were changed for it: a report card's amount (`the "Net Worth" report card should show "…"`), opening a report
(`from its card`), the formatting options (`the formatting option "Number format" should be "…"`) and removing a
category (`I remove the category "…" from the budget`).

The phrases start with an optional "I" or "we" (`When I add a transaction:`, `And add a transaction:`). With that, they
were checked again, both ways, against webship-js 2.0.22 and `@webship-js/diffy-steps` 2.1.4: no clash.

## The app's own tests and this pack

The app tests itself with Playwright (`packages/desktop-client/e2e`, MIT, read at commit 0043230 of December 2026,
nothing copied). Its page models name the hooks the steps rely on:

| The app's own tests | In this pack |
| --- | --- |
| `configuration-page.ts`: "Start budgeting", "Create new file"; `bootstrap-page.ts` | starting a budget file; the first-run setup (the build sets the password) |
| `navigation.ts`: "Add account", the `Sidebar` navigation, its account rows | adding and opening accounts, the sidebar's balances |
| `account-page.ts`: `account-name`, `account-balance`, `new-transaction`, `add-button`, the cells `payee`, `category`, `debit`, `credit`, "Split Transaction", "Account menu" | adding, splitting and changing transactions |
| `close-account-modal.ts`: `close-account-modal`, "Select account..." | closing an account |
| `budget-page.ts`: `budget-table`, `row`, `budget`, `balance`, `category-name`, `selected-budget-month`, "Next month" | the budget page |
| `edit-rule-modal.ts`, `rules-page.ts`: `edit-rule-modal`, `condition-list`, `action-list`, `field-select`, `op-select`, `[data-popover]` | adding a rule, the rules list |
| `schedule-edit-modal.ts`, `schedules-page.ts`: `schedule-edit-modal`, the table's `name`, `payee`, `account`, `amount`, `status` | adding a schedule, the schedules list |
| `payees-page.ts`, `reports-page.ts`, `settings-page.ts` | the payees list, the reports page, the settings |

## Testing this package

```bash
npm ci
npm run test:examples    # every step's JSDoc examples match it and nothing else; every feature step resolves; no platform name
npm run test:paths       # a feature named on the command line runs alone
npx cucumber-js --dry-run
SITE_DIR="$PWD/../actual-budget-site" .github/scripts/build-ddev-site.sh
npx cucumber-js          # the whole suite
npm run test:must-fail   # the assertions that must fail, each with its message and a hint
.github/scripts/start-standalone.sh
LAUNCH_URL=http://127.0.0.1:18095 npx cucumber-js
.github/scripts/start-standalone.sh stop
```

## How the steps were written

Every step was written from a round of manual testing in the browser first: the first-run setup and the sign-in (and a
refused password), the first-run welcome, the files list and a new file, an account added and closed, transactions
entered, split, changed, imported and reconciled, the budget page and its menus, categories and groups, payees, rules,
schedules, the reports and the settings. That round found what the steps must know:

- the server refuses everything after 500 requests a minute from one address, and one load of the app is some 200
  files: hence the test site's front;
- the app needs a cross-origin isolated page; a browser flag such as `--disable-web-security` stops it;
- a payee or a category typed in a transaction is taken from its list when the cell is left with Tab;
- an account with no transactions is deleted, not closed, when it is closed: the sample budget's closed account has a
  history;
- an imported transaction is cleared; one entered by hand is not;
- reconciling with a matching balance says "All reconciled!" and offers "Lock transactions"; a padlock then replaces
  the cleared mark;
- a split keeps an empty line at its foot;
- the budget page shows the month of its month bar; the summary says "To Budget" or "Overbudgeted";
- the rollover of overspending is set per month, from the balance menu.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE).

## Logo

The logo in this README is the Actual Budget mark from [Simple Icons](https://simpleicons.org) 16.37.0 (CC0-1.0), filled
with the brand colour the set lists (`#6B46C1`). It is not part of the npm package. The Actual Budget name and logo
belong to their owner; this pack is not affiliated with or endorsed by them.
