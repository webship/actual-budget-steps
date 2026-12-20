'use strict';

// What this pack sets up for every scenario, and the entry point of the package (`main`). Not a step file.
//
// A scenario starts signed out, with no budget file of its own. The budget files a scenario makes
// (`When I start a new budget file "…"`) are deleted from the server after it, through the server's own API
// (the files the server held before the scenario stay), so a run leaves the server as it found it.

const { Before, After } = require('@cucumber/cucumber');
const h = require('./actual-budget-helpers');

Before(function () {
  this.budgetHandle = null;
  this.budgetServerToken = null;
  this.budgetFilesBefore = null;
  this.budgetTransaction = null;
});

After(async function () {
  if (!this.budgetFilesBefore) return;
  const kept = this.budgetFilesBefore;
  // A new file reaches the server a moment after it is made: wait for it, then delete every file the scenario added.
  let added = [];
  for (let i = 0; i < 20; i += 1) {
    added = (await h.serverFiles(this)).filter((f) => !kept.has(f.fileId));
    if (added.length >= (this.budgetFilesMade || 1)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  for (const f of added) await h.deleteServerFile(this, f.fileId);
});
