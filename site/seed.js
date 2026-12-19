#!/usr/bin/env node
'use strict';

// Sets up the budget server for the test suite, with the budgeting app's own API package (@actual-app/api):
//
//   1. the server password, the first time (the server's own first-run setup, POST /account/bootstrap);
//   2. the sample budget file "Household Sample", made up from start to end: accounts, category groups and
//      categories, payees, transactions over this month and the two before it, budgeted amounts, a rule, a
//      schedule. No real bank data. It is made once: a file of that name already on the server is left as it is.
//
//   node site/seed.js              set up (both steps)
//   node site/seed.js --password   only step 1: the server password is the one given, again (after --hold too)
//   node site/seed.js --hold       hold the server: change its password to a long random one, kept in HELD_FILE
//                                  (only its owner reads it); the given password is refused until --password
//   node site/seed.js --counts     print the budget files of the server, one per line (a run must leave them as they
//                                  were), and the size of the sample (accounts, transactions, categories, payees)
//
// Settings (environment):
//   SERVER_URL      the server (http://127.0.0.1:5006)
//   PASSWORD_FILE   a file that holds the server password (read, never printed); else PASSWORD, else the
//                   workspace's shared password
//   SAMPLE_NAME     the sample budget's name (Household Sample)
//   API_DATA_DIR    a folder for the API's own copy of the budget (a temporary folder, removed afterwards)
//   HELD_FILE       where --hold keeps the random password (data/.held-password beside this file)

const fs = require('fs');
const os = require('os');
const path = require('path');

const SERVER_URL = (process.env.SERVER_URL || 'http://127.0.0.1:5006').replace(/\/+$/, '');
const SAMPLE_NAME = process.env.SAMPLE_NAME || 'Household Sample';
const HELD_FILE = process.env.HELD_FILE || path.join(__dirname, 'data', '.held-password');
const PASSWORD = process.env.PASSWORD_FILE
  ? fs.readFileSync(process.env.PASSWORD_FILE, 'utf8').trim()
  : (process.env.PASSWORD || 'dD.123123ddd');

async function call(method, route, body, token) {
  const res = await fetch(`${SERVER_URL}${route}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { 'x-actual-token': token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (json.status !== 'ok') throw new Error(`${method} ${route}: ${res.status} ${json.reason || JSON.stringify(json)}`);
  return json.data;
}

async function serverFiles(token) {
  return (await call('GET', '/sync/list-user-files', null, token)).filter((f) => !f.deleted);
}

/** YYYY-MM-DD of a day of a month counted from this one (0 this month, -1 the month before). */
function day(monthOffset, dayOfMonth) {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthOffset, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const n = Math.min(dayOfMonth, last, monthOffset === 0 ? now.getUTCDate() : last);
  return `${d.toISOString().slice(0, 7)}-${String(n).padStart(2, '0')}`;
}
const month = (offset) => day(offset, 1).slice(0, 7);
const cents = (amount) => Math.round(amount * 100);

async function counts() {
  const { token } = await call('POST', '/account/login', { loginMethod: 'password', password: PASSWORD });
  const files = await serverFiles(token);
  for (const f of files.sort((a, b) => a.name.localeCompare(b.name))) console.log(`file ${f.name}`);
  const sample = files.find((f) => f.name === SAMPLE_NAME);
  if (!sample) return;
  await withApi(async (api) => {
    await api.downloadBudget(sample.groupId);
    const accounts = await api.getAccounts();
    const closed = accounts.filter((a) => a.closed).length;
    let transactions = 0;
    for (const a of accounts) transactions += (await api.getTransactions(a.id, '1970-01-01', '2999-12-31')).length;
    console.log(`sample accounts ${accounts.length} (closed ${closed})`);
    console.log(`sample transactions ${transactions}`);
    console.log(`sample categories ${(await api.getCategories()).length}`);
    console.log(`sample payees ${(await api.getPayees()).length}`);
    console.log(`sample rules ${(await api.getRules()).length}`);
    console.log(`sample schedules ${(await api.getSchedules()).length}`);
  });
}

async function withApi(fn) {
  const api = require('@actual-app/api');
  const dataDir = process.env.API_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'budget-seed-'));
  fs.mkdirSync(dataDir, { recursive: true });
  await api.init({ dataDir, serverURL: SERVER_URL, password: PASSWORD, verbose: false });
  try {
    await fn(api);
  } finally {
    await api.shutdown();
    if (!process.env.API_DATA_DIR) fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

async function login(password) {
  return (await call('POST', '/account/login', { loginMethod: 'password', password })).token;
}

/** The server password is PASSWORD: set the first time, or given back after --hold. Returns a token. */
async function password() {
  const boot = await call('GET', '/account/needs-bootstrap');
  if (!boot.bootstrapped) {
    await call('POST', '/account/bootstrap', { password: PASSWORD });
    console.log('Set the server password.');
    return login(PASSWORD);
  }
  if (fs.existsSync(HELD_FILE)) {
    const held = fs.readFileSync(HELD_FILE, 'utf8').trim();
    await call('POST', '/account/change-password', { password: PASSWORD, currentPassword: held }, await login(held));
    fs.rmSync(HELD_FILE, { force: true });
    console.log('Gave the server its password back.');
  }
  return login(PASSWORD);
}

/** Holds the server: a long random password nobody types, kept in HELD_FILE for --password. */
async function hold() {
  if (fs.existsSync(HELD_FILE)) {
    console.log('The server is already held.');
    return;
  }
  const token = await login(PASSWORD);
  const random = require('crypto').randomBytes(24).toString('hex');
  fs.mkdirSync(path.dirname(HELD_FILE), { recursive: true });
  fs.writeFileSync(HELD_FILE, random + '\n', { mode: 0o600 });
  await call('POST', '/account/change-password', { password: random, currentPassword: PASSWORD }, token);
  console.log('The server now refuses its password, until seed.js --password.');
}

async function seed() {
  const token = await password();
  if ((await serverFiles(token)).some((f) => f.name === SAMPLE_NAME)) {
    console.log(`The sample budget "${SAMPLE_NAME}" is already on the server.`);
    return;
  }

  await withApi(async (api) => {
    await api.runImport(SAMPLE_NAME, async () => {
      // Accounts (made up). The balance is the starting balance, two months ago.
      const accounts = {};
      for (const [name, balance, offbudget] of [
        ['Everyday Checking', 2400, false],
        ['Rainy Day Savings', 5000, false],
        ['Travel Card', -350, false],
        ['Home Investment', 12000, true],
        ['Old Wallet', 20, false],
      ]) {
        accounts[name] = await api.createAccount({ name, offbudget }, cents(balance));
      }

      // Categories (the income group of a new budget stays: "Income").
      const categories = {};
      const groups = { Everyday: ['Groceries', 'Dining Out', 'Transport'], Home: ['Rent', 'Utilities'], Fun: ['Hobbies'] };
      for (const [group, names] of Object.entries(groups)) {
        const groupId = await api.createCategoryGroup({ name: group });
        for (const name of names) categories[name] = await api.createCategory({ name, group_id: groupId });
      }
      for (const c of await api.getCategories()) {
        if (c.is_income && !categories[c.name]) categories[c.name] = c.id;
      }

      // Payees.
      const payees = {};
      for (const name of ['Corner Grocer', 'Harbor Cafe', 'City Transit', 'Maple Lettings', 'Bright Power Co', 'Example Payroll', 'Paint and Brush']) {
        payees[name] = await api.createPayee({ name });
      }

      // Transactions over this month and the two before it.
      const t = (m, d, payee, category, amount, notes) => ({
        date: day(m, d), payee: payees[payee], category: categories[category], amount: cents(amount), notes,
      });
      const checking = [];
      for (const m of [-2, -1, 0]) {
        checking.push(
          t(m, 1, 'Example Payroll', 'Income', 3200, 'Salary'),
          t(m, 2, 'Maple Lettings', 'Rent', -1200, 'Rent'),
          t(m, 5, 'Corner Grocer', 'Groceries', -86.4, 'Weekly shop'),
          t(m, 12, 'Corner Grocer', 'Groceries', -64.15, 'Weekly shop'),
          t(m, 8, 'Bright Power Co', 'Utilities', -72.3, 'Power bill'),
          t(m, 10, 'City Transit', 'Transport', -45, 'Travel pass'),
        );
      }
      await api.addTransactions(accounts['Everyday Checking'], checking);
      await api.addTransactions(accounts['Travel Card'], [
        t(-1, 14, 'Harbor Cafe', 'Dining Out', -38.5, 'Lunch'),
        t(0, 3, 'Harbor Cafe', 'Dining Out', -42.75, 'Dinner'),
        t(0, 4, 'Paint and Brush', 'Hobbies', -27.9, 'Brushes'),
      ]);
      await api.addTransactions(accounts['Rainy Day Savings'], [t(-1, 28, 'Example Payroll', 'Income', 150, 'Interest')]);
      // An account with a history can only be closed, not deleted: it stays under "Closed accounts".
      await api.addTransactions(accounts['Old Wallet'], [t(-2, 20, 'Corner Grocer', 'Groceries', -20, 'Last coins')]);
      await api.closeAccount(accounts['Old Wallet']);

      // Budgeted amounts, this month and the two before it; overspending of "Dining Out" carries over.
      const amounts = { Groceries: 400, 'Dining Out': 60, Transport: 80, Rent: 1200, Utilities: 150, Hobbies: 50 };
      for (const m of [-2, -1, 0]) {
        for (const [name, amount] of Object.entries(amounts)) await api.setBudgetAmount(month(m), categories[name], cents(amount));
      }
      await api.setBudgetCarryover(month(0), categories['Dining Out'], true);

      // A rule: City Transit is always "Transport".
      await api.createRule({
        stage: 'default',
        conditionsOp: 'and',
        conditions: [{ field: 'payee', op: 'is', value: payees['City Transit'] }],
        actions: [{ op: 'set', field: 'category', value: categories.Transport }],
      });

      // A schedule: the rent, on the second of every month.
      await api.createSchedule({
        name: 'Monthly rent',
        payee: payees['Maple Lettings'],
        account: accounts['Everyday Checking'],
        amount: cents(-1200),
        amountOp: 'is',
        date: { frequency: 'monthly', start: day(1, 2), interval: 1, endMode: 'never' },
        posts_transaction: false,
      });
    });
  });
  console.log(`Made the sample budget "${SAMPLE_NAME}" on the server.`);
}

const arg = process.argv[2] || '';
({ '--counts': counts, '--password': () => password().then(() => console.log('The server password is set.')), '--hold': hold }[arg] || seed)().catch((err) => {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
