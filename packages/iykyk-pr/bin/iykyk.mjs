#!/usr/bin/env node

import { runWizard } from "../src/wizard.mjs";

runWizard().catch((error) => {
  console.error(`\nIYKYK setup failed: ${error.message}`);
  process.exitCode = 1;
});
