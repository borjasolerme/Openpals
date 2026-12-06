// Read before main.tsx's first-paint writes: applySkin stamps openpals-skin on every boot.
const PRIOR_RUN_KEYS = ["openpals-skin", "openpals-installed", "openpals-email-gate", "openpals-drafts"];

export function hasPriorRun(store: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return PRIOR_RUN_KEYS.some((key) => store?.getItem(key) != null);
  } catch {
    return false;
  }
}
