// Mutation testing of who may and of row writes: small changes made to
// the sign-in, the session, the access checks and the rows' service, one
// at a time, each of which some test should fail on. Those are held by
// the integration tests, on PostgreSQL: a run starts one database per
// worker (vitest.mutation.config.ts) and takes hours. Not part of
// `check`:
//
//   pnpm --filter @anygriddb/api test:mutation --mutate src/auth/access.ts
//   pnpm --filter @anygriddb/api test:mutation --concurrency 4
//
// The run is core's (its reasons are written there): what differs is
// below. STRYKER_CONCURRENCY sets how many workers run.

import core from "../../packages/core/stryker.config.mjs";

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
export default {
  ...core,
  vitest: { configFile: "vitest.mutation.config.ts" },
  mutate: [
    "src/auth/**/*.ts",
    "src/services/rows.ts",
    "!src/**/*.test.ts",
    "!src/**/*.test-helpers.ts",
    // A list of passwords: data, no logic.
    "!src/auth/common-passwords.ts",
  ],
  // A test that starts a database and signs people in takes seconds: a
  // mutant waits for its tests at most this long past their dry run.
  timeoutMS: 60_000,
  // The first run of every test, which says which tests reach each
  // mutant, takes some ten minutes on one worker.
  dryRunTimeoutMinutes: 40,
};
