/**
 * Per-flow health ratings shared by the Dashboard's Process Flow Scorecards
 * and the Business Processes search tiles, so the two can never disagree.
 *
 *   SOX       red = under 75% of controls free of open deviations, or 3+ High
 *             deviations; amber = any open deviation; green = in scope, none open
 *   Security  red = breach probability ≥ 25%; amber ≥ 15%
 *   Defect    red = failure probability ≥ 15%; amber ≥ 10%
 *   Jira      the Process Change Heat Map rating (overdue / due-soon points)
 *   Support   the Vendor Support tab's rating
 *   Overall   Critical = 2+ red; Needs attention = 1 red or 2+ amber
 */
import { getApplicationSupportIndex, getFlowScorecards, getJiraFlowAggregates, getVendorSupport, type ApplicationSupport, type JiraFlowAggregate, type SupportFlow } from '../api';
import type { FlowScorecard } from '../types';
import { RAG_COLOR } from './domainExposure';

export type Level = 'red' | 'amber' | 'green' | 'none';
export const LEVEL_COLOR: Record<Level, string> = { ...RAG_COLOR, none: '#d9d9d9' };
export const LEVEL_RANK: Record<Level, number> = { red: 0, amber: 1, green: 2, none: 3 };
export const LEVEL_LABEL: Record<Level, string> = { red: 'Critical', amber: 'Needs attention', green: 'Healthy', none: 'No data' };

export function soxLevel(sox: FlowScorecard['sox'] | undefined): Level {
  if (!sox?.inScope) return 'none';
  if ((sox.compliancePct ?? 100) < 75 || sox.bySeverity.High >= 3) return 'red';
  if (sox.openDeviations > 0) return 'amber';
  return 'green';
}
export function securityLevel(security: FlowScorecard['security'] | undefined): Level {
  if (!security) return 'none';
  if (security.probability >= 25) return 'red';
  if (security.probability >= 15) return 'amber';
  return 'green';
}
export function defectLevel(defect: FlowScorecard['defect'] | undefined): Level {
  if (!defect) return 'none';
  if (defect.probability >= 15) return 'red';
  if (defect.probability >= 10) return 'amber';
  return 'green';
}
export function supportLevel(support: SupportFlow | undefined): Level {
  if (!support || support.rating === 'no data') return 'none';
  return support.rating;
}
export function overallLevel(levels: Level[]): Level {
  const red = levels.filter((l) => l === 'red').length;
  const amber = levels.filter((l) => l === 'amber').length;
  if (red >= 2) return 'red';
  if (red === 1 || amber >= 2) return 'amber';
  return levels.some((l) => l !== 'none') ? 'green' : 'none';
}
export const worstLevel = (levels: Level[]): Level => levels.reduce((w, l) => (LEVEL_RANK[l] < LEVEL_RANK[w] ? l : w), 'none' as Level);

export interface FlowHealth {
  diagramId: string;
  scorecard?: FlowScorecard;
  jira?: JiraFlowAggregate;
  support?: SupportFlow;
  levels: { sox: Level; jira: Level; security: Level; defect: Level; support: Level };
  overall: Level;
}
export interface FlowHealthIndex {
  byId: Map<string, FlowHealth>;
  /** Which sources loaded; a failed one leaves its measure at 'none'. */
  sources: { scorecards: boolean; jira: boolean; support: boolean };
  loadedAt: number;
}

// The three sources are slow-ish (Jira especially); share one load for a
// couple of minutes across every component that asks.
const TTL_MS = 2 * 60 * 1000;
let cached: { at: number; promise: Promise<FlowHealthIndex> } | null = null;

export function loadFlowHealth({ fresh = false } = {}): Promise<FlowHealthIndex> {
  if (cached && !fresh && Date.now() - cached.at < TTL_MS) return cached.promise;
  const promise = (async () => {
    const [scorecards, jira, support] = await Promise.all([
      getFlowScorecards().catch(() => null),
      getJiraFlowAggregates().catch(() => null),
      getVendorSupport().catch(() => null),
    ]);
    const cards = new Map((scorecards?.scorecards || []).map((c) => [c.diagramId, c]));
    const jiraById = new Map((jira?.flows || []).map((f) => [f.diagramId, f]));
    const supportById = new Map((support?.flows || []).map((f) => [f.diagramId, f]));
    const ids = new Set([...cards.keys(), ...jiraById.keys(), ...supportById.keys()]);
    const byId = new Map<string, FlowHealth>();
    for (const id of ids) {
      const scorecard = cards.get(id);
      const j = jiraById.get(id);
      const s = supportById.get(id);
      const levels = {
        sox: soxLevel(scorecard?.sox),
        jira: (j && j.issueCount ? j.rag : 'none') as Level,
        security: securityLevel(scorecard?.security),
        defect: defectLevel(scorecard?.defect),
        support: supportLevel(s),
      };
      byId.set(id, { diagramId: id, scorecard, jira: j, support: s, levels, overall: overallLevel(Object.values(levels)) });
    }
    return { byId, sources: { scorecards: Boolean(scorecards), jira: Boolean(jira), support: Boolean(support) }, loadedAt: Date.now() };
  })();
  cached = { at: Date.now(), promise };
  promise.catch(() => { cached = null; });
  return promise;
}

let appCached: { at: number; promise: Promise<Map<string, ApplicationSupport>> } | null = null;
/** Vendor support per application (lower-cased acronym), shared and cached like loadFlowHealth. */
export function loadApplicationSupport({ fresh = false } = {}): Promise<Map<string, ApplicationSupport>> {
  if (appCached && !fresh && Date.now() - appCached.at < TTL_MS) return appCached.promise;
  const promise = getApplicationSupportIndex().then((r) => new Map(Object.entries(r.byAcronym || {})));
  appCached = { at: Date.now(), promise };
  promise.catch(() => { appCached = null; });
  return promise;
}
