import type { SiteHistoryEntry } from "./site-history/types";
import { SITE_HISTORY_ALL } from "./generated/corpus/history-all";
import { primeSiteHistory } from "./site-history/registry";

// The full record, eagerly: for tests, scripts and audits. The app itself
// loads one file per profile through `site-history/registry`.
export type { SiteHistoryEntry } from "./site-history/types";
export { withSiteHistoryDeepSections } from "./site-history/apply";

export const SITE_HISTORY: Record<string, SiteHistoryEntry> = SITE_HISTORY_ALL as unknown as Record<string, SiteHistoryEntry>;

primeSiteHistory(SITE_HISTORY);
