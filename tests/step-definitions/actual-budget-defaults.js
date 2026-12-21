'use strict';

// What this pack sets up for every scenario, and the entry point of the package (`main`). Not a step file.
//
// A scenario starts signed out, with no budget file of its own. The budget files a scenario makes
// (`When I start a new budget file "…"`) are deleted from the server after it, through the server's own API
// (the files the server held before the scenario stay), so a run leaves the server as it found it.

const { Before, After } = require('@cucumber/cucumber');
const { eventually } = require('webship-js/tests/step-definitions/webship');
const h = require('./actual-budget-helpers');

Before(function () {
  this.budgetHandle = null;
  this.budgetServerToken = null;
  this.budgetFilesBefore = null;
  this.budgetTransaction = null;
});

After(async function ({ result }) {
  if (!this.budgetFilesBefore) return;
  const kept = this.budgetFilesBefore;
  // A scenario that failed may have failed before its file was made: delete what the server lists now.
  if (result && result.status !== 'PASSED') {
    for (const f of (await h.serverFiles(this)).filter((x) => !kept.has(x.fileId))) await h.deleteServerFile(this, f.fileId);
    return;
  }
  // A new file reaches the server a moment after it is made: wait for it, then delete every file the scenario added.
  // A file left behind would break the next run, so a miss fails the scenario.
  const made = this.budgetFilesMade || 1;
  const files = await eventually(this, () => h.serverFiles(this), (all) => all.filter((f) => !kept.has(f.fileId)).length >= made, {
    message: `The server did not list the ${made} budget file(s) the scenario made, so they could not be deleted.`,
    found: (all) => (all ? `the files ${h.listed(all.map((f) => f.name))}` : 'no answer from the server'),
    hint: 'Delete them by hand in the budget files list, so the next run starts clean.',
  });
  const added = files.filter((f) => !kept.has(f.fileId));
  for (const f of added) await h.deleteServerFile(this, f.fileId);
});
