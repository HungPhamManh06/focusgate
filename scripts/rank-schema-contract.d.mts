/** Types for `rank-schema-contract.mjs`, used by the workspace tests. */

export const RANK_TABLES: string[];
export const RANK_GUARDED_TABLES: string[];
export const RANK_UNGUARDED_TABLES: { table: string; reason: string }[];
export const WRITE_MASK_ALL_VERBS: number;

export function rankInventoryProblems(
  rows: { relname: string; relrowsecurity: boolean }[],
): string[];

export function rankGuardProblems(
  rows: { relname: string; write_mask: number | string }[],
): string[];

export function rankExecuteGrantProblems(
  rows: {
    signature: string;
    present?: boolean;
    authenticated: boolean;
    anon: boolean;
  }[],
  options: { apiRoleAllowed: boolean },
): string[];
