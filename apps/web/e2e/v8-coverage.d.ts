// The coverage library ships no types: what the journeys use of it, as the
// V8 inspector gives a script's coverage.
declare module "@bcoe/v8-coverage" {
  export type RangeCov = {
    startOffset: number;
    endOffset: number;
    count: number;
  };
  export type FunctionCov = {
    functionName: string;
    ranges: RangeCov[];
    isBlockCoverage: boolean;
  };
  export type ScriptCov = {
    scriptId: string;
    url: string;
    functions: FunctionCov[];
  };
  export type ProcessCov = { result: ScriptCov[] };
  export function mergeProcessCovs(
    processCovs: readonly ProcessCov[],
  ): ProcessCov;
}
