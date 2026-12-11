// Mutation testing of the app's logic: small changes made to its modules
// one at a time, each of which some test should fail on. The screens
// (`.tsx`) are the journeys', which Stryker does not run: only the
// modules in `.ts` are changed. Not part of `check`:
//
//   pnpm --filter @anygriddb/web test:mutation
//   pnpm --filter @anygriddb/web test:mutation --mutate "lib/undo*.ts"
//
// The run is core's (its reasons are written there): what differs is
// below. STRYKER_CONCURRENCY sets how many workers run.

import core from "../../packages/core/stryker.config.mjs";

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
export default {
  ...core,
  // A Lingui macro's copy is the catalogs', and its macro refuses the
  // code a mutant would put in its place.
  plugins: [...core.plugins, "./stryker-lingui.mjs"],
  ignorers: ["lingui-macros"],
  vitest: { configFile: "vitest.mutation.config.mts" },
  mutate: [
    "lib/**/*.ts",
    "components/**/*.ts",
    "!**/*.test.ts",
    "!**/*.test-helpers.ts",
  ],
};
