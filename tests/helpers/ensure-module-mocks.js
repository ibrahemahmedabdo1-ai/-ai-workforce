// `mock.module()` exists in Node 22/24 only behind --experimental-test-module-mocks.
// Import this FIRST in any test file that uses it: when the flag is missing the file re-runs itself once with the
// flag, so `node --test tests/x.test.js`, `npm test` and CI all behave the same. Nothing is skipped or loosened.
import { mock } from "node:test";
import { spawnSync } from "node:child_process";

if (typeof mock.module !== "function") {
  if (process.env.AW_TEST_RELAUNCHED === "1") {
    console.error("mock.module is unavailable even with --experimental-test-module-mocks; this Node version (" + process.version + ") is not supported by these tests.");
    process.exit(1);
  }
  const r = spawnSync(process.execPath, ["--experimental-test-module-mocks", ...process.execArgv, process.argv[1]], {
    stdio: "inherit", env: { ...process.env, AW_TEST_RELAUNCHED: "1" }
  });
  process.exit(r.status ?? 1);
}
