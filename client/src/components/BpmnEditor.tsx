import { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import type { ReactNode } from 'react';
import BpmnModeler from 'bpmn-js/lib/Modeler';
import {
  BpmnPropertiesPanelModule,
  BpmnPropertiesProviderModule,
} from 'bpmn-js-properties-panel';
import { Modal } from 'antd';
import dayjs from 'dayjs';
import { getTaskNames, getServers, getDatabases, getApplicationReferenceForNeighborhood, getSystemComponentLinkedTypes, getSystemComponentRecordsLinkedToApplication, getDiagramNotes, saveDiagramNotes, getDiagramSoxControls, getDiagramVendorSupport, type DiagramSupportResponse, type SupportApplicationSummary, type SupportRating, getSoxControl } from '../api';
import type { LinkedSystemComponentRecord } from '../api';
import type { ApplicationItem, CapabilityMatch, DiagramNote, DiagramNoteHistoryEntry, DiagramSoxControls, SoxControl, SoxDeviation } from '../types';
import bpmniqModdle from '../bpmniq-moddle.json';
import {
  buildExactApplicationIdentifierSet,
  findBestFuzzyApplicationMatch,
  findExactApplicationMatches,
  getPreferredApplicationDisplayName,
  getPreferredApplicationIdentifier,
  normalizeApplicationLookupValue,
} from '../utils/applicationMatching';
import { mergeTaskApplicationNames } from '../utils/taskApplicationMigration';
import ApplicationRecordDetails from './ApplicationRecordDetails';

export const EMPTY_DIAGRAM = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn2:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:bpmn2="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  id="sample-diagram" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn2:process id="Process_1" isExecutable="false">
    <bpmn2:startEvent id="StartEvent_1" />
  </bpmn2:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_2" bpmnElement="StartEvent_1">
        <dc:Bounds height="36.0" width="36.0" x="412.0" y="240.0" />
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn2:definitions>`;

export interface BpmnEditorHandle {
  getXml: () => Promise<string>;
  fitViewport: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  validateTasks: () => Promise<void>;
  replaceAppNames: (replacements: Map<string, string>) => Promise<void>;
  replaceTaskNames: (replacements: Map<string, string>) => Promise<void>;
  // Live read straight from the bpmn-js elementRegistry — reflects
  // in-progress, unsaved edits (used by the Quantitative Modeling "what-if"
  // screen to recompute its gauges as the user edits, without a save/XML
  // round-trip).
  getTaskApplications: () => { taskId: string; taskName: string; apps: string[] }[];
  // Select a task by name and scroll it into view (API sequence panel). On a
  // composite canvas, sectionIndex picks the stacked section (0 = unprefixed,
  // n = "stack_n_" element ids). Returns false if no task matched.
  focusTaskByName: (taskName: string, sectionIndex?: number) => boolean;
  // Fit the whole diagram in view (zooming out as needed), leaving room for
  // the title banner. fitViewport() keeps 100% zoom; this one doesn't.
  fitAll: () => void;
}

interface BpmnEditorProps {
  xml: string;
  importTrigger?: number;
  onXmlChange?: (xml: string) => void;
  onDirty?: () => void;
  showProperties?: boolean;
  allApplicationNames?: string[];
  allApplications?: ApplicationItem[];
  allBusinessFlowNames?: string[];
  allTaskNames?: string[];
  allActorNames?: string[];
  diagramName?: string;
  diagramStatus?: string | null;
  canEditDiagramName?: boolean;
  isInFactory?: boolean;
  isAlreadyLoaded?: boolean;
  readOnly?: boolean;
  onNavigateToFactory?: (tab: string, searchTerm: string, mode?: 'view' | 'add', extra?: { applications?: string[]; actor?: string }) => void;
  // Navigates to System Components > Applications with an exact search on
  // the application's correlation ID, so exactly one record shows — used by
  // the "View in Application Component" button below.
  onApplicationLinkClick?: (applicationName: string, correlationId?: string | null, rowSearchText?: string) => void;
  onTaskSelect?: (task: { name: string; id: string } | null) => void;
  selectedCapability?: CapabilityMatch | null;
  isCapabilityAssigned?: boolean;
  onCapabilityAssignToggle?: (capability: CapabilityMatch) => void;
  onCapabilityViewInCatalog?: (capability: CapabilityMatch) => void;
  onCapabilityBack?: () => void;
  onAddToFactory?: () => void;
  onDeleteAndReload?: () => void;
  onSaveAsNew?: (newName: string) => void;
  onDiagramNameClick?: () => void;
  // "View in BPMN Component" button in the diagram properties panel — jumps
  // to this diagram's own Business Process Flow row in the Model Components
  // table view, same as onNavigateToFactory('tasks', …)/('actors', …) do for
  // the Task/Actor buttons below.
  onViewBusinessFlowComponent?: () => void;
  onNewDiagram?: () => void;
  onDiagramNameChange?: (name: string) => void;
  diagramBreadcrumb?: string;
  // The current single diagram's Mongo _id (null for an unsaved/local
  // diagram) — sticky notes are pinned to this id. Ignored when sectionTitles
  // is set (composite canvas), where each section carries its own diagramId.
  diagramId?: string | null;
  // Signed-in user id — stamped as createdBy/updatedBy and into each sticky
  // note's history entries (see appendNoteHistory below).
  currentUserId?: string | null;
  // When the canvas holds more than one diagram stacked together (the
  // composite/rollup view), one canvas-anchored title banner is rendered per
  // section instead of the single diagramName banner — see composeStackedDiagramXml
  // in App.tsx, which produces the same id-prefix scheme used here to group
  // each section's elements.
  sectionTitles?: Array<{ prefix: string; name: string; breadcrumb?: string; diagramId?: string }> | null;
  // Process Change Radar: Jira issues (not yet Done/Closed) that touch this
  // canvas. impactByDiagramId is keyed by literal diagram id — a Business
  // Process Flow-linked issue has no task-level anchor, so it badges the
  // diagram's own title banner instead. impactByApplicationName is keyed by
  // normalizeImpactName(name) below — a task gets a count-badge overlay if
  // any of its applications has entries here. Omit both (or leave empty) for
  // the normal Diagrams tab — no overlays render without them.
  impactByDiagramId?: Record<string, ImpactIssueLike[]>;
  impactByApplicationName?: Record<string, ImpactIssueLike[]>;
  onImpactIndicatorClick?: (issues: ImpactIssueLike[], context: { elementType: 'task' | 'diagram'; elementName: string; diagramId?: string }) => void;
  // Process Optimizer: a proposed change to highlight directly on this task.
  // Keyed by normalizeImpactName(task name) — the only reliable link back to
  // a canvas element, since Diagram.tasks[]._id (what the optimizer agent's
  // tools call taskId) is a Mongo-assigned id with no relationship to the
  // bpmn:task element's own `id` attribute (extractTasks() in diagrams.js
  // never preserves it). Omit for the normal Diagrams tab and the Baseline
  // panel — only the What-If canvas in Quantitative Modeling passes this.
  optimizerFindingByTaskName?: Record<string, OptimizerFindingLike>;
  onOptimizerFindingClick?: (finding: OptimizerFindingLike, taskName: string) => void;
  // SOX controls (soxcontrols collection): a shield icon on every task,
  // application row and diagram title that has controls attached; clicking
  // it opens the control details in the right-hand column. Controls are
  // fetched here per diagramId (single or every composite section), same as
  // sticky notes. Defaults to showProperties, since the details render in
  // the properties column.
  showSoxControls?: boolean;
  /** Vendor support badges (application rows, title banner, app card). Defaults to showSoxControls. */
  showVendorSupport?: boolean;
  /** Title-banner vendor support badge click: open the Vendor Support tab on this flow. */
  onOpenVendorSupport?: (diagramId: string) => void;
  // Diagrams tab type-ahead text: tasks, application rows and the title /
  // breadcrumb text containing it (case-insensitive) are highlighted.
  searchHighlightTerm?: string;
}

// An application row clicked on the canvas, shown in the right column.
interface SelectedApplication {
  name: string;
  taskName: string;
  taskId: string;
  usedByTasks?: string[];
  soxControls?: SoxControl[];
  vendorSupport?: SupportApplicationSummary | null;
}

// Vendor support (Vendor Support tab ratings): colors and short labels.
const SUPPORT_COLOR: Record<SupportRating, string> = { red: '#cf1322', amber: '#d48806', green: '#389e0d', 'no data': '#8c8c8c' };
const SUPPORT_BG: Record<SupportRating, string> = { red: '#fff1f0', amber: '#fffbe6', green: '#f6ffed', 'no data': '#fafafa' };
const SUPPORT_BORDER: Record<SupportRating, string> = { red: '#ffa39e', amber: '#ffe58f', green: '#b7eb8f', 'no data': '#d9d9d9' };
const SUPPORT_LABEL: Record<SupportRating, string> = { red: 'Critical', amber: 'Needs attention', green: 'Supported', 'no data': 'No data' };
// A server with a slash: "out of vendor support".
const SUPPORT_ICON_SVG = (size: number, color: string) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><line x1="7" y1="7.5" x2="7.01" y2="7.5"/><line x1="7" y1="16.5" x2="7.01" y2="16.5"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`;
const pctText = (n?: number) => `${Math.round(n || 0)}%`;
function supportSummaryTitle(s: SupportApplicationSummary | DiagramSupportResponse['flow'], heading: string): string {
  const now = s.checkpoints?.[0];
  const y1 = s.checkpoints?.[1];
  const y3 = s.checkpoints?.[3];
  if (!now || !s.totals) return `${heading}: no catalogued servers or software`;
  return [
    `${heading}: ${SUPPORT_LABEL[s.rating as SupportRating]}`,
    `${s.totals.servers} servers · ${s.totals.software} software installs`,
    `Now: ${now.serversAffected} servers (${pctText(now.serversPct)}) · ${now.software} software (${pctText(now.softwarePct)}) unsupported`,
    y1 ? `In 1 year: ${pctText(y1.serversPct)} servers · ${pctText(y1.softwarePct)} software` : null,
    y3 ? `In 3 years: ${pctText(y3.serversPct)} servers · ${pctText(y3.softwarePct)} software` : null,
    s.nextLoss ? `Next to lose support: ${s.nextLoss.product} ${s.nextLoss.version} on ${s.nextLoss.date}` : null,
    'Hardware dates are estimates unless an administrator entered the vendor date.',
  ].filter(Boolean).join('\n');
}

// Catalog fields shown on the application details card, in display order.
const APPLICATION_DETAIL_FIELDS: Array<{ key: keyof ApplicationItem; label: string }> = [
  { key: 'correlationId', label: 'App ID' },
  { key: 'acronym', label: 'Acronym' },
  { key: 'applicationType', label: 'Type' },
  { key: 'businessCriticality', label: 'Criticality' },
  { key: 'lifecycle', label: 'Lifecycle' },
  { key: 'lifecycleStatus', label: 'Lifecycle status' },
  { key: 'installType', label: 'Install type' },
  { key: 'userInterface', label: 'User interface' },
  { key: 'owner', label: 'Owner' },
  { key: 'discoverySource', label: 'Discovery source' },
];

// Yes/no risk flags, shown as chips when set.
const APPLICATION_FLAG_FIELDS: Array<{ key: keyof ApplicationItem; label: string }> = [
  { key: 'internetFacing', label: 'Internet facing' },
  { key: 'customerFacing', label: 'Customer facing' },
  { key: 'soxFsa', label: 'SOX / FSA' },
  { key: 'pciData', label: 'PCI data' },
  { key: 'pciDataStored', label: 'PCI data stored' },
  { key: 'handleSpi', label: 'Handles SPI' },
  { key: 'storeSpi', label: 'Stores SPI' },
  { key: 'cpniIndicator', label: 'CPNI' },
];

function isYesValue(value: unknown): boolean {
  return ['y', 'yes', 'true', '1'].includes(String(value ?? '').trim().toLowerCase());
}

const SEARCH_HIT_MARKER = 'search-hit';
const SEARCH_MARK_STYLE = 'background:#ffe58f;color:inherit;border-radius:2px;padding:0 1px;';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textMatchesSearch(text: unknown, term: string): boolean {
  return Boolean(term) && String(text || '').toLowerCase().includes(term);
}

// React version: wraps every occurrence of term in a <mark>.
function highlightSearchText(text: string, term: string): ReactNode {
  if (!term || !textMatchesSearch(text, term)) return text;
  return text.split(new RegExp(`(${escapeRegExp(term)})`, 'ig')).map((part, index) => (
    part.toLowerCase() === term
      ? <mark key={index} style={{ background: '#ffe58f', color: 'inherit', borderRadius: 2, padding: '0 1px' }}>{part}</mark>
      : part
  ));
}

// DOM version, for overlay HTML built outside React.
function appendSearchHighlightedText(target: HTMLElement, text: string, term: string) {
  if (!term || !textMatchesSearch(text, term)) {
    target.textContent = text;
    return;
  }
  text.split(new RegExp(`(${escapeRegExp(term)})`, 'ig')).forEach((part) => {
    if (!part) return;
    if (part.toLowerCase() === term) {
      const mark = document.createElement('mark');
      mark.style.cssText = SEARCH_MARK_STYLE;
      mark.textContent = part;
      target.appendChild(mark);
    } else {
      target.appendChild(document.createTextNode(part));
    }
  });
}

// Minimal shape BpmnEditor needs from a ProcessOptimizerTaskDiffEntry (see
// types.ts) — kept local rather than importing the full type, same reasoning
// as ImpactIssueLike above.
export interface OptimizerFindingLike {
  op: 'add' | 'remove' | 'retarget_application' | 'rename';
  reason: string;
  detail?: Record<string, unknown>;
}

// Minimal shape BpmnEditor itself needs from a Jira impact issue — kept
// local (rather than importing the full JiraImpactIssue type) so this file
// doesn't need to know about Process Change Radar's data model beyond
// "does it have a key, and is it overdue".
export interface ImpactIssueLike {
  key: string;
  isOverdue: boolean;
}

// Must exactly match the normalization server/routes/processChangeRadar.js
// uses when building issuesByApplicationName — otherwise an
// otherwise-matching application name won't find its issues.
function normalizeImpactName(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}

// SOX control icon — a shield with a check, in a purple distinct from every
// other overlay color on the canvas (Jira amber/red, optimizer op colors,
// application blue/orange).
const SOX_COLOR = '#531dab';
const SOX_BG = '#f9f0ff';
const SOX_BORDER = '#d3adf7';
const SOX_SHIELD_SVG = (size: number, color: string) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l8 3v6c0 5-3.5 9.5-8 11-4.5-1.5-8-6-8-11V5l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>`;
const SOX_RISK_STYLE: Record<string, { bg: string; fg: string; border: string }> = {
  High: { bg: '#fff1f0', fg: '#cf1322', border: '#ffa39e' },
  Medium: { bg: '#fffbe6', fg: '#ad6800', border: '#ffe58f' },
  Low: { bg: '#f6ffed', fg: '#389e0d', border: '#b7eb8f' },
};
const SOX_RISK_ORDER: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
function sortSoxControls(controls: SoxControl[]): SoxControl[] {
  // Controls with open deviations first (worst deviation first), then by audit risk.
  const devRank = (c: SoxControl) => { const w = soxWorstSeverity(soxOpenDeviations([c])); return w ? SOX_RISK_ORDER[w] : 3; };
  return [...controls].sort((a, b) => devRank(a) - devRank(b) || (SOX_RISK_ORDER[a.auditRisk] ?? 3) - (SOX_RISK_ORDER[b.auditRisk] ?? 3) || a.controlId.localeCompare(b.controlId));
}
// Deviations still needing action (anything not Closed) across a control set.
function soxOpenDeviations(controls: SoxControl[]): SoxDeviation[] {
  const seen = new Set<string>();
  return controls.flatMap((c) => c.deviations || []).filter((d) => {
    if (d.remediation?.status === 'Closed' || seen.has(d.deviationId)) return false;
    seen.add(d.deviationId);
    return true;
  });
}
function soxWorstSeverity(deviations: SoxDeviation[]): 'High' | 'Medium' | 'Low' | null {
  if (deviations.some((d) => d.severity === 'High')) return 'High';
  if (deviations.some((d) => d.severity === 'Medium')) return 'Medium';
  return deviations.length ? 'Low' : null;
}
const SOX_DEVIATION_DOT: Record<string, string> = { High: '#f5222d', Medium: '#fa8c16', Low: '#fadb14' };
// Small "!" dot appended to a shield badge when its controls have open deviations.
function soxDeviationDotHtml(controls: SoxControl[], size = 14): HTMLElement | null {
  const open = soxOpenDeviations(controls);
  const worst = soxWorstSeverity(open);
  if (!worst) return null;
  const dot = document.createElement('span');
  dot.textContent = open.length > 1 ? String(open.length) : '!';
  dot.style.cssText = `display:inline-flex;align-items:center;justify-content:center;min-width:${size}px;height:${size}px;padding:0 3px;border-radius:${size / 2}px;background:${SOX_DEVIATION_DOT[worst]};color:${worst === 'Low' ? '#614700' : '#fff'};font-size:${size - 5}px;font-weight:800;line-height:1;margin-left:2px;box-shadow:0 0 0 1.5px #fff;`;
  return dot;
}
function soxSummaryTitle(controls: SoxControl[]): string {
  const high = controls.filter((c) => c.auditRisk === 'High').length;
  const open = soxOpenDeviations(controls);
  const deviationLine = open.length ? `\n⚠ ${open.length} open deviation${open.length === 1 ? '' : 's'} (worst: ${soxWorstSeverity(open)}) — ${open.slice(0, 3).map((d) => d.deviationId).join(', ')}${open.length > 3 ? '…' : ''}` : '';
  return `${controls.length} SOX control${controls.length === 1 ? '' : 's'}${high ? ` (${high} high audit risk)` : ''} — click for details${deviationLine}\n${controls.slice(0, 6).map((c) => `${c.controlId}  ${c.title}${c.deviations?.length ? '  ⚠' : ''}`).join('\n')}${controls.length > 6 ? '\n…' : ''}`;
}

// Sticky-note palette — classic Post-it colors, first is the default for a
// newly created note.
const STICKY_NOTE_COLORS = ['#fff59d', '#ffe0b2', '#f8bbd0', '#c8e6c9', '#bbdefb', '#e1bee7'];
// Human-readable names for the history log ("Changed color to Blue") —
// parallel to STICKY_NOTE_COLORS above.
const STICKY_NOTE_COLOR_NAMES: Record<string, string> = {
  '#fff59d': 'Yellow',
  '#ffe0b2': 'Peach',
  '#f8bbd0': 'Pink',
  '#c8e6c9': 'Green',
  '#bbdefb': 'Blue',
  '#e1bee7': 'Purple',
};
// Crisp, unambiguous absolute timestamp for a note's created/updated/history
// dates — e.g. "Sep 9, 3:45 PM". Falls back to an em dash for a note that
// predates a field (shouldn't happen for new notes, but old data may lack it).
function formatNoteTimestamp(value?: string | null): string {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('MMM D, h:mm A') : '—';
}

const DARK_ORANGE = '#cc7000';
const DEFAULT_STROKE = 'blue';
const VALID_TASK_TEXT_BLUE = '#1677ff';
// Vertical gap, in fixed screen pixels (not diagram units, so it stays
// constant regardless of zoom), between a title banner's bottom edge and the
// top of the diagram content (its first swim lane) it sits above.
const TITLE_SCREEN_GAP_PX = 10;
// The title banner scales with the canvas zoom, pinned at its bottom-left
// corner (the anchor just above the first lane), so it grows and shrinks
// with the diagram instead of staying a fixed screen size.
function titleBannerTransform(scale?: number): { transform: string; transformOrigin: string } {
  const s = scale && Number.isFinite(scale) && scale > 0 ? scale : 1;
  return { transform: `translate(0, -100%) scale(${s})`, transformOrigin: 'left bottom' };
}
// Minimum diagram-space distance a start event's left edge must keep from
// its lane's left edge, so it doesn't sit on top of the lane's rotated
// actor-name label (matches server/lib/bpmnXmlBuilder.js's
// LANE_X + LANE_LABEL_MARGIN + 10 for freshly generated diagrams — applied
// here too so already-saved diagrams get the same clearance on open,
// without needing to be regenerated).
const START_EVENT_LANE_CLEARANCE = 40;

/** Returns true for Task, UserTask, ServiceTask, SubProcess, CallActivity, etc. */
function isActivityType(type?: string): boolean {
  if (!type) return false;
  return type.includes('Task') || type.includes('SubProcess') || type.includes('CallActivity');
}

function normalizeBusinessFlowLookupValue(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function splitStoredApplicationNames(value: string): string[] {
  return String(value || '')
    .split(/[\r\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

const BpmnEditor = forwardRef<BpmnEditorHandle, BpmnEditorProps>(
  ({ xml, importTrigger, onXmlChange, onDirty, showProperties = true, allApplicationNames = [], allApplications = [], allBusinessFlowNames = [], allTaskNames = [], allActorNames = [], diagramName, diagramStatus, canEditDiagramName = false, isInFactory, isAlreadyLoaded, readOnly, onNavigateToFactory, onApplicationLinkClick, onTaskSelect, selectedCapability, isCapabilityAssigned = false, onCapabilityAssignToggle, onCapabilityViewInCatalog, onCapabilityBack, onAddToFactory, onDeleteAndReload, onSaveAsNew, onDiagramNameClick, onViewBusinessFlowComponent, onNewDiagram, onDiagramNameChange, diagramBreadcrumb, diagramId, currentUserId, sectionTitles, impactByDiagramId, impactByApplicationName, onImpactIndicatorClick, optimizerFindingByTaskName, onOptimizerFindingClick, showSoxControls, showVendorSupport, onOpenVendorSupport, searchHighlightTerm }, ref) => {
    const searchTerm = String(searchHighlightTerm || '').trim().toLowerCase();
    const searchTermRef = useRef(searchTerm);
    searchTermRef.current = searchTerm;
    const renderSearchHighlightsRef = useRef<(m?: any) => void>(() => {});
    const canvasRef = useRef<HTMLDivElement>(null);
    const propertiesRef = useRef<HTMLDivElement>(null);
    const modelerRef = useRef<any>(null);
    const xmlRef = useRef<string>(xml);
    const importingRef = useRef(false);
    const importVersionRef = useRef(0);
    const taskNamesRef = useRef<string[]>([]);
    const diagramNameRef = useRef(diagramName);
    diagramNameRef.current = diagramName;
    const sectionTitlesRef = useRef(sectionTitles);
    sectionTitlesRef.current = sectionTitles;
    const invalidTaskNamesRef = useRef<Set<string>>(new Set());
    const autocompleteRef = useRef<HTMLDivElement | null>(null);
    const appPopoverRef = useRef<HTMLDivElement | null>(null);
    const appActionMenuRef = useRef<HTMLDivElement | null>(null);
    const popoverDirtyRef = useRef(false);

    // Properties panel resize & collapse state
    const [propsWidth, setPropsWidth] = useState(280);
    const [propsCollapsed, setPropsCollapsed] = useState(false);
    const propsResizing = useRef(false);
    const propsStartX = useRef(0);
    const propsStartW = useRef(280);
    const allAppNamesRef = useRef<string[]>(allApplicationNames);
    const allApplicationsRef = useRef<ApplicationItem[]>(allApplications);
    const applicationCatalogRef = useRef<ApplicationItem[] | null>(null);
    const applicationCatalogLoadingRef = useRef<Promise<ApplicationItem[]> | null>(null);
    const renderAppOverlaysRef = useRef<(m?: any) => void>(() => {});
    const renderImpactOverlaysRef = useRef<(m?: any) => void>(() => {});
    const renderOptimizerOverlaysRef = useRef<(m?: any) => void>(() => {});
    const impactByApplicationNameRef = useRef(impactByApplicationName);
    impactByApplicationNameRef.current = impactByApplicationName;
    const onImpactIndicatorClickRef = useRef(onImpactIndicatorClick);
    onImpactIndicatorClickRef.current = onImpactIndicatorClick;
    const optimizerFindingByTaskNameRef = useRef(optimizerFindingByTaskName);
    optimizerFindingByTaskNameRef.current = optimizerFindingByTaskName;
    const onOptimizerFindingClickRef = useRef(onOptimizerFindingClick);
    onOptimizerFindingClickRef.current = onOptimizerFindingClick;
    const getTaskAppsRef = useRef<(bo: any) => string[]>(() => []);
    const [selectedApp, setSelectedApp] = useState<SelectedApplication | null>(null);
    const [selectedTask, setSelectedTask] = useState<{ name: string; id: string } | null>(null);
    const [selectedLane, setSelectedLane] = useState<{ name: string; id: string } | null>(null);
    const [diagramSelected, setDiagramSelected] = useState(false);
    const [editingDiagramName, setEditingDiagramName] = useState(false);
    const [editNameValue, setEditNameValue] = useState('');
    const [newDiagramName, setNewDiagramName] = useState('');
    // The diagram title banner is anchored to a point in diagram (canvas)
    // coordinates — just above the top-center of the diagram's content —
    // rather than fixed to the viewport, so it pans and zooms together with
    // the diagram itself. titleAnchorRef holds the diagram-space point;
    // titleScreenPos holds it converted to on-screen pixels for the current
    // viewbox (recomputed on pan/zoom/edit — see computeTitleAnchor/
    // updateTitleScreenPosition below).
    const titleAnchorRef = useRef<{ x: number; y: number } | null>(null);
    const [titleScreenPos, setTitleScreenPos] = useState<{ left: number; top: number; scale: number } | null>(null);
    // Composite (stacked) canvas mode: one anchor/position per section
    // instead of the single titleAnchorRef/titleScreenPos above — see
    // computeSectionAnchors/updateSectionScreenPositions and the
    // sectionTitles prop.
    const sectionAnchorsRef = useRef<Array<{ x: number; y: number; name: string; breadcrumb?: string }>>([]);
    const [sectionScreenPositions, setSectionScreenPositions] = useState<Array<{ left: number; top: number; scale?: number; name: string; breadcrumb?: string }>>([]);
    // Sticky notes (Diagrams tab) — keyed by the Diagram _id they're pinned
    // to, so both single-diagram and composite (stacked) canvases share the
    // same storage/rendering path. See DiagramNote in types.ts for why
    // position is stored relative to each diagram's own content anchor.
    const [notesByDiagram, setNotesByDiagram] = useState<Record<string, DiagramNote[]>>({});
    const notesByDiagramRef = useRef<Record<string, DiagramNote[]>>({});
    notesByDiagramRef.current = notesByDiagram;
    const loadedNoteDiagramIdsRef = useRef<Set<string>>(new Set());
    const [notesCollapsed, setNotesCollapsed] = useState(false);
    // Which stacked diagram (by _id) a click on a composite title banner most
    // recently selected — that's the diagram new notes attach to. Not used
    // in single-diagram mode, where diagramId itself is unambiguous.
    const [selectedNoteTargetId, setSelectedNoteTargetId] = useState<string | null>(null);
    const selectedNoteTargetIdRef = useRef<string | null>(null);
    selectedNoteTargetIdRef.current = selectedNoteTargetId;
    const [noteScreenPositions, setNoteScreenPositions] = useState<Record<string, { left: number; top: number }>>({});
    const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
    const noteDragStateRef = useRef<{ noteId: string; ownerId: string; startClientX: number; startClientY: number; startDx: number; startDy: number } | null>(null);
    // Note id -> its text when the textarea gained focus, so blur can tell
    // whether the user actually changed anything (see handleNoteTextBlur).
    const noteTextBeforeEditRef = useRef<Record<string, string>>({});
    const noteContextMenuRef = useRef<HTMLDivElement | null>(null);
    const diagramIdRef = useRef(diagramId);
    diagramIdRef.current = diagramId;
    // Generic "what's linked to this application" modal — drives both the
    // right-click menu options and the dialog contents entirely from
    // discoverComponentTypesLinkedToTarget() (server) rather than a fixed
    // list of type names, so a new uploaded type with an FK_ column to
    // Applications shows up automatically.
    const [linkedComponentTypes, setLinkedComponentTypes] = useState<string[]>([]);
    const linkedComponentTypesRef = useRef<string[]>([]);
    const [linkedRecordsModalOpen, setLinkedRecordsModalOpen] = useState(false);
    const [linkedRecordsModalType, setLinkedRecordsModalType] = useState('');
    const [linkedRecordsModalAppName, setLinkedRecordsModalAppName] = useState('');
    const [linkedRecordsList, setLinkedRecordsList] = useState<LinkedSystemComponentRecord[]>([]);
    const [linkedRecordsLoading, setLinkedRecordsLoading] = useState(false);
    const [selectedLinkedRecordId, setSelectedLinkedRecordId] = useState<string | null>(null);

    // Keep the latest values in refs to avoid stale closures
    xmlRef.current = xml;
    allAppNamesRef.current = allApplicationNames;
    allApplicationsRef.current = allApplications;
    if (allTaskNames.length) taskNamesRef.current = allTaskNames;
    const actorNamesRef = useRef<string[]>(allActorNames);
    actorNamesRef.current = allActorNames;
    linkedComponentTypesRef.current = linkedComponentTypes;

    // Discover which System Components types (Servers, Software, any future
    // upload) have an FK_ column pointing at Applications — drives the
    // right-click menu below. Fetched once; the bpmn-js event handlers read
    // it via the ref since they're set up outside React's render cycle.
    useEffect(() => {
      let cancelled = false;
      getSystemComponentLinkedTypes('Applications')
        .then((types) => { if (!cancelled) setLinkedComponentTypes(types); })
        .catch(() => { if (!cancelled) setLinkedComponentTypes([]); });
      return () => { cancelled = true; };
    }, []);

    // Load sticky notes for whichever diagram(s) are currently on the canvas
    // — the single diagramId, or every section's diagramId in composite mode
    // — the first time each is seen. A diagram's notes are re-fetched only
    // once per mount; edits made here are kept in local state (and persisted
    // via saveDiagramNotes) rather than re-read from the server.
    useEffect(() => {
      const ids = sectionTitles?.length
        ? Array.from(new Set(sectionTitles.map((section) => section.diagramId).filter((id): id is string => Boolean(id))))
        : (diagramId ? [diagramId] : []);
      const toLoad = ids.filter((id) => !loadedNoteDiagramIdsRef.current.has(id));
      if (!toLoad.length) return;
      toLoad.forEach((id) => loadedNoteDiagramIdsRef.current.add(id));
      let cancelled = false;
      Promise.all(toLoad.map((id) => getDiagramNotes(id).catch(() => [] as DiagramNote[]))).then((results) => {
        if (cancelled) return;
        setNotesByDiagram((current) => {
          const next = { ...current };
          toLoad.forEach((id, index) => { next[id] = results[index] || []; });
          return next;
        });
      });
      return () => { cancelled = true; };
    }, [diagramId, sectionTitles]);

    // ─── SOX controls ───────────────────────────────────────────────────
    // Fetched once per diagram id on screen (like sticky notes above) and
    // kept per diagram, so on a composite canvas each task's icon resolves
    // against its own section's diagram (see soxDiagramIdForElement below).
    const soxEnabled = showSoxControls ?? showProperties;
    const soxEnabledRef = useRef(soxEnabled);
    soxEnabledRef.current = soxEnabled;
    const [soxByDiagram, setSoxByDiagram] = useState<Record<string, DiagramSoxControls>>({});
    const soxByDiagramRef = useRef<Record<string, DiagramSoxControls>>({});
    soxByDiagramRef.current = soxByDiagram;
    const loadedSoxDiagramIdsRef = useRef<Set<string>>(new Set());
    const renderSoxOverlaysRef = useRef<(m?: any) => void>(() => {});
    const [soxPanel, setSoxPanel] = useState<{ heading: string; subheading: string; controls: SoxControl[] } | null>(null);
    const [expandedSoxControlId, setExpandedSoxControlId] = useState<string | null>(null);
    // Opens the control details in the right-hand column, expanding it (and
    // widening it to a readable width) if the user had collapsed/narrowed it.
    const openSoxPanel = (heading: string, subheading: string, controls: SoxControl[]) => {
      const sorted = sortSoxControls(controls);
      setSoxPanel({ heading, subheading, controls: sorted });
      setExpandedSoxControlId(sorted.length === 1 || soxOpenDeviations(sorted.slice(0, 1)).length ? sorted[0].controlId : null);
      setPropsCollapsed(false);
      setPropsWidth((w) => Math.max(w, 400));
    };
    const openSoxPanelRef = useRef(openSoxPanel);
    openSoxPanelRef.current = openSoxPanel;

    // Clicking an application row: show its details in the right column,
    // opening and widening the column if needed (same as openSoxPanel).
    const selectApplication = (app: SelectedApplication) => {
      setSoxPanel(null);
      setSelectedApp(app);
      setPropsCollapsed(false);
      setPropsWidth((w) => Math.max(w, 380));
    };
    const selectApplicationRef = useRef(selectApplication);
    selectApplicationRef.current = selectApplication;

    useEffect(() => {
      if (!soxEnabled) return;
      const ids = sectionTitles?.length
        ? Array.from(new Set(sectionTitles.map((section) => section.diagramId).filter((id): id is string => Boolean(id))))
        : (diagramId ? [diagramId] : []);
      const toLoad = ids.filter((id) => !loadedSoxDiagramIdsRef.current.has(id));
      if (!toLoad.length) return;
      toLoad.forEach((id) => loadedSoxDiagramIdsRef.current.add(id));
      let cancelled = false;
      Promise.all(toLoad.map((id) => getDiagramSoxControls(id).catch(() => null))).then((results) => {
        if (cancelled) return;
        setSoxByDiagram((current) => {
          const next = { ...current };
          toLoad.forEach((id, index) => { if (results[index]) next[id] = results[index] as DiagramSoxControls; });
          return next;
        });
      });
      return () => {
        cancelled = true;
        // Allow a retry if this effect is torn down before the fetch lands.
        toLoad.forEach((id) => { if (!soxByDiagramRef.current[id]) loadedSoxDiagramIdsRef.current.delete(id); });
      };
    }, [diagramId, sectionTitles, soxEnabled]);

    // ─── Vendor support ─────────────────────────────────────────────────
    // Per diagram on screen, like SOX: the flow summary for the title banner
    // and a per-application breakdown for the application rows and card.
    const supportEnabled = showVendorSupport ?? soxEnabled;
    const supportEnabledRef = useRef(supportEnabled);
    supportEnabledRef.current = supportEnabled;
    const [supportByDiagram, setSupportByDiagram] = useState<Record<string, DiagramSupportResponse>>({});
    const supportByDiagramRef = useRef<Record<string, DiagramSupportResponse>>({});
    supportByDiagramRef.current = supportByDiagram;
    const loadedSupportDiagramIdsRef = useRef<Set<string>>(new Set());
    const onOpenVendorSupportRef = useRef(onOpenVendorSupport);
    onOpenVendorSupportRef.current = onOpenVendorSupport;
    useEffect(() => {
      if (!supportEnabled) return;
      const ids = sectionTitles?.length
        ? Array.from(new Set(sectionTitles.map((section) => section.diagramId).filter((id): id is string => Boolean(id))))
        : (diagramId ? [diagramId] : []);
      const toLoad = ids.filter((id) => !loadedSupportDiagramIdsRef.current.has(id));
      if (!toLoad.length) return;
      toLoad.forEach((id) => loadedSupportDiagramIdsRef.current.add(id));
      let cancelled = false;
      Promise.all(toLoad.map((id) => getDiagramVendorSupport(id).catch(() => null))).then((results) => {
        if (cancelled) return;
        setSupportByDiagram((current) => {
          const next = { ...current };
          toLoad.forEach((id, index) => { if (results[index]) next[id] = results[index] as DiagramSupportResponse; });
          return next;
        });
      });
      return () => {
        cancelled = true;
        toLoad.forEach((id) => { if (!supportByDiagramRef.current[id]) loadedSupportDiagramIdsRef.current.delete(id); });
      };
    }, [diagramId, sectionTitles, supportEnabled]);

    // Close the details panel when the canvas switches to a different diagram.
    useEffect(() => { setSoxPanel(null); }, [diagramId]);

    // Recompute note screen positions whenever the note set itself changes
    // (loaded, added, deleted) — pan/zoom/import changes are handled by the
    // updateNoteScreenPositions() calls alongside the title-banner ones above.
    useEffect(() => {
      updateNoteScreenPositions();
      // updateNoteScreenPositions is a plain function redefined every render
      // (it closes over refs, not state, so redefinition doesn't change its
      // behavior) — omitted from deps to avoid running on every render.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [notesByDiagram]);

    useEffect(() => () => removeNoteContextMenu(), []);

    const getAppMetaMatches = (appName: string) => findExactApplicationMatches(allApplicationsRef.current, appName);

    const getAppMeta = (appName: string) => getAppMetaMatches(appName).selected;

    const getAppDisplayName = (appName: string) => getPreferredApplicationDisplayName(getAppMeta(appName), appName);

    const loadApplicationCatalog = async () => {
      if (applicationCatalogRef.current?.length) return applicationCatalogRef.current;
      if (!applicationCatalogLoadingRef.current) {
        applicationCatalogLoadingRef.current = getApplicationReferenceForNeighborhood('System Components')
          .then((applications) => {
            const catalog = Array.isArray(applications) ? applications : [];
            if (catalog.length) {
              applicationCatalogRef.current = catalog;
            }
            applicationCatalogLoadingRef.current = null;
            return catalog;
          })
          .catch(() => {
            applicationCatalogLoadingRef.current = null;
            return [] as ApplicationItem[];
          });
      }
      return applicationCatalogLoadingRef.current;
    };

    const findApplicationReference = (value: string): ApplicationItem | null => {
      const normalizedValue = normalizeApplicationLookupValue(value);
      if (!normalizedValue) return null;
      return allApplicationsRef.current.find((app) => [app.correlationId, app.acronym, app.name]
        .map((candidate) => normalizeApplicationLookupValue(candidate))
        .includes(normalizedValue)) || null;
    };

    const createApplicationEntry = (value: string) => {
      const match = findApplicationReference(value);
      return {
        name: String(value || '').trim(),
        correlationId: match?.correlationId || null,
        acronym: match?.acronym || null,
      };
    };

    const replaceTaskAppIdentifier = async (taskId: string, currentAppName: string, application: ApplicationItem) => {
      const replacementIdentifier = getPreferredApplicationIdentifier(application);
      const modeler = modelerRef.current;
      if (!replacementIdentifier || !modeler) return false;

      const elementRegistry = modeler.get('elementRegistry');
      const moddleInst = modeler.get('moddle');
      const element = elementRegistry.get(taskId);
      const businessObject = element?.businessObject;
      if (!businessObject) return false;

      const currentApps = getTaskAppsRef.current(businessObject);
      const nextApps = Array.from(
        new Map(
          currentApps
            .flatMap((name) => splitStoredApplicationNames(name))
            .map((name) => normalizeApplicationLookupValue(name) === normalizeApplicationLookupValue(currentAppName)
              ? createApplicationEntry(replacementIdentifier)
              : createApplicationEntry(name))
            .map((entry: any) => [normalizeApplicationLookupValue(entry?.correlationId || entry?.acronym || entry?.name), entry])
        ).values()
      );

      if (!businessObject.extensionElements) {
        businessObject.extensionElements = moddleInst.create('bpmn:ExtensionElements', { values: [] });
        businessObject.extensionElements.$parent = businessObject;
      }

      businessObject.extensionElements.values = (businessObject.extensionElements.values || []).filter(
        (entry: any) => entry.$type !== 'bpmniq:TaskApplications'
      );

      if (nextApps.length) {
        const apps = nextApps.map((entry: any) => {
          const app = moddleInst.create('bpmniq:Application', {
            name: entry.name,
            correlationId: entry.correlationId || null,
            acronym: entry.acronym || null,
          });
          return app;
        });
        const container = moddleInst.create('bpmniq:TaskApplications', { applications: apps });
        container.$parent = businessObject.extensionElements;
        apps.forEach((app: any) => { app.$parent = container; });
        businessObject.extensionElements.values.push(container);
      }

      renderAppOverlaysRef.current();
      const { xml: updated } = await modeler.saveXML({ format: true });
      onXmlChange?.(updated);

      setSelectedApp((currentSelectedApp) => {
        if (!currentSelectedApp) return currentSelectedApp;
        if (currentSelectedApp.taskId !== taskId) return currentSelectedApp;
        if (normalizeApplicationLookupValue(currentSelectedApp.name) !== normalizeApplicationLookupValue(currentAppName)) return currentSelectedApp;
        return { ...currentSelectedApp, name: replacementIdentifier };
      });

      return true;
    };

    const ensureResolvedDiagramApplication = async (appName: string, taskId: string): Promise<ApplicationItem | null> => {
      const exactMatch = getAppMetaMatches(appName);
      if (exactMatch.selected) return exactMatch.selected;

      const fuzzyMatch = findBestFuzzyApplicationMatch(allApplicationsRef.current, appName);
      if (!fuzzyMatch) return null;

      return await new Promise<ApplicationItem | null>((resolve) => {
        Modal.confirm({
          title: 'Confirm application match',
          okText: 'Confirm match',
          cancelText: 'Cancel',
          content: (
            <div className="text-sm" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>
                <strong>Diagram application:</strong> {appName}
              </div>
              <div>
                <strong>Reference application:</strong> {getPreferredApplicationDisplayName(fuzzyMatch.app, fuzzyMatch.identifier)}
              </div>
              <div>
                <strong>Stored identifier:</strong> {fuzzyMatch.identifier}
              </div>
              <div>
                <strong>Matched on:</strong> {fuzzyMatch.matchedOn} ({fuzzyMatch.matchedValue})
              </div>
              <div>
                <strong>Similarity score:</strong> {(fuzzyMatch.score * 100).toFixed(0)}%
              </div>
            </div>
          ),
          onOk: async () => {
            const applied = await replaceTaskAppIdentifier(taskId, appName, fuzzyMatch.app);
            resolve(applied ? fuzzyMatch.app : null);
          },
          onCancel: () => resolve(null),
        });
      });
    };

    const toLabel = (key: string) =>
      key
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/^./, (ch) => ch.toUpperCase());

    const isKeyLikeString = (value: string): boolean => {
      const text = value.trim();
      if (!text) return false;
      const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text);
      const mongoIdLike = /^[0-9a-f]{24}$/i.test(text);
      const longOpaqueToken = /^[A-Za-z0-9_-]{20,}$/i.test(text) && /\d/.test(text) && /[A-Za-z]/.test(text);
      return uuidLike || mongoIdLike || longOpaqueToken;
    };

    const renderFieldValue = (value: unknown) => {
      if (value === null || value === undefined || value === '') return '—';
      if (Array.isArray(value)) {
        if (!value.length) return '—';
        return <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{JSON.stringify(value, null, 2)}</pre>;
      }
      if (typeof value === 'object') {
        return <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{JSON.stringify(value, null, 2)}</pre>;
      }
      if (typeof value === 'boolean') return value ? 'true' : 'false';
      return String(value);
    };

    // Generic replacement for the old per-type loadServersForApp/loadDatabasesForApp —
    // works for any componentType discovered by getSystemComponentLinkedTypes(), so a
    // future type needs zero changes here. The list response already carries each
    // record's full `values`, so there's no separate detail fetch on selection.
    const loadLinkedRecordsForApp = async (componentType: string, appName: string, taskId?: string, explicitApp?: ApplicationItem | null) => {
      let app = explicitApp || getAppMeta(appName);
      if (!app && taskId) {
        app = await ensureResolvedDiagramApplication(appName, taskId);
      }

      const correlationId = String(app?.correlationId || '').trim();

      setLinkedRecordsModalType(componentType);
      setLinkedRecordsModalOpen(true);
      setLinkedRecordsModalAppName(getAppDisplayName(appName));
      setLinkedRecordsLoading(true);
      setSelectedLinkedRecordId(null);
      try {
        const rows = correlationId
          ? await getSystemComponentRecordsLinkedToApplication(componentType, correlationId)
          : [];
        setLinkedRecordsList(rows);
      } catch {
        setLinkedRecordsList([]);
      } finally {
        setLinkedRecordsLoading(false);
      }
    };

    useImperativeHandle(ref, () => ({
      getXml: async () => {
        const { xml: out } = await modelerRef.current.saveXML({ format: true });
        return out;
      },
      getTaskApplications: () => {
        const m = modelerRef.current;
        if (!m) return [];
        const elementRegistry = m.get('elementRegistry');
        const tasks = elementRegistry.filter((el: any) => isActivityType(el.businessObject?.$type));
        return tasks.map((el: any) => ({
          taskId: el.id,
          taskName: el.businessObject?.name || el.id,
          apps: getTaskAppsRef.current(el.businessObject),
        }));
      },
      focusTaskByName: (taskName: string, sectionIndex?: number) => {
        const m = modelerRef.current;
        if (!m) return false;
        const norm = (value: string) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const target = norm(taskName);
        const elementRegistry = m.get('elementRegistry');
        const matches = elementRegistry.filter((el: any) => isActivityType(el.businessObject?.$type) && norm(el.businessObject?.name) === target);
        if (!matches.length) return false;
        const sectionOf = (el: any) => {
          const prefix = /^stack_(\d+)_/.exec(String(el.id));
          return prefix ? Number(prefix[1]) : 0;
        };
        const element = (typeof sectionIndex === 'number' ? matches.find((el: any) => sectionOf(el) === sectionIndex) : null) || matches[0];
        try {
          m.get('selection').select(element);
          const canvas = m.get('canvas');
          if (typeof canvas.scrollToElement === 'function') canvas.scrollToElement(element, { top: 120, bottom: 120, left: 160, right: 160 });
        } catch {
          return false;
        }
        return true;
      },
      fitViewport: () => {
        if (modelerRef.current) fitViewportWithTitleRoom(modelerRef.current);
      },
      fitAll: () => {
        try {
          const canvas = modelerRef.current?.get('canvas');
          if (!canvas) return;
          canvas.zoom('fit-viewport', 'auto');
          const vbox = canvas.viewbox();
          // Pad in diagram units: room on the left for the palette, on top for
          // the title banner.
          const padLeft = vbox.width * 0.07;
          const padRight = vbox.width * 0.02;
          const padTop = vbox.height * 0.25;
          canvas.viewbox({ x: vbox.x - padLeft, y: vbox.y - padTop, width: vbox.width + padLeft + padRight, height: vbox.height + padTop + padRight });
        } catch { /* canvas not ready */ }
      },
      zoomIn: () => {
        const canvas = modelerRef.current?.get('canvas');
        if (canvas) canvas.zoom(canvas.zoom() * 1.2);
      },
      zoomOut: () => {
        const canvas = modelerRef.current?.get('canvas');
        if (canvas) canvas.zoom(canvas.zoom() / 1.2);
      },
      validateTasks: async () => {
        if (modelerRef.current) await validateAndColorTasks(modelerRef.current);
      },
      replaceAppNames: async (replacements: Map<string, string>) => {
        const m = modelerRef.current;
        if (!m) return;
        const elementRegistry = m.get('elementRegistry');
        const moddle = m.get('moddle');
        let changed = false;

        // Build annotation app map (same logic as renderAppOverlays)
        const annotationAppMap = new Map<string, string[]>();
        const allElements = elementRegistry.getAll();
        for (const el of allElements) {
          const bo = el.businessObject;
          if (bo?.$type === 'bpmn:Association' || bo?.$type === 'bpmn2:Association') {
            const srcRef = bo.sourceRef;
            const tgtRef = bo.targetRef;
            if (!srcRef || !tgtRef) continue;
            const annBo = srcRef.$type?.includes('TextAnnotation') ? srcRef : tgtRef.$type?.includes('TextAnnotation') ? tgtRef : null;
            const taskBo = srcRef.$type?.includes('TextAnnotation') ? tgtRef : tgtRef.$type?.includes('TextAnnotation') ? srcRef : null;
            if (!annBo || !taskBo) continue;
            const type = taskBo.$type;
            if (!type || !/task|subProcess/i.test(type)) continue;
            const text = annBo.text?.trim();
            if (!text || (text.includes('|') && text.includes(':'))) continue;
            const apps = text.split(',').map((s: string) => s.trim()).filter(Boolean);
            if (apps.length) {
              const taskId = taskBo.id || taskBo.$attrs?.id;
              const existing = annotationAppMap.get(taskId) || [];
              annotationAppMap.set(taskId, [...existing, ...apps]);
            }
          }
        }

        elementRegistry.filter((el: any) => {
          const type = el.businessObject?.$type;
          return type && /task|subProcess/i.test(type);
        }).forEach((el: any) => {
          const bo = el.businessObject;
          const exts = bo.extensionElements?.values || [];
          const container = exts.find((e: any) => e.$type === 'bpmniq:TaskApplications');

          // Get current app names from extension elements or annotation fallback
          let currentNames: string[] = [];
          if (container?.applications?.length) {
            currentNames = container.applications.flatMap((a: any) => splitStoredApplicationNames(String(a.name || a.correlationId || '')));
          } else if (annotationAppMap.has(el.id)) {
            currentNames = annotationAppMap.get(el.id) || [];
          }
          if (!currentNames.length) return;

          const newNames = currentNames.map((n: string) => replacements.get(n.toLowerCase().trim()) || n);
          if (newNames.some((n: string, i: number) => n !== currentNames[i])) {
            // Ensure extensionElements exists
            if (!bo.extensionElements) {
              bo.extensionElements = moddle.create('bpmn:ExtensionElements', { values: [] });
              bo.extensionElements.$parent = bo;
            }
            // Remove existing TaskApplications if any
            bo.extensionElements.values = (bo.extensionElements.values || []).filter(
              (e: any) => e.$type !== 'bpmniq:TaskApplications'
            );
            // Create new TaskApplications with replaced names
            const apps = newNames.flatMap((name: string) => splitStoredApplicationNames(name)).map((name: string) => {
              const app = moddle.create('bpmniq:Application', { name });
              return app;
            });
            const newContainer = moddle.create('bpmniq:TaskApplications', { applications: apps });
            newContainer.$parent = bo.extensionElements;
            apps.forEach((a: any) => { a.$parent = newContainer; });
            bo.extensionElements.values.push(newContainer);
            changed = true;
          }
        });
        if (changed) {
          const { xml: updated } = await m.saveXML({ format: true });
          onXmlChange?.(updated);
          renderAppOverlaysRef.current();
        }
      },
      replaceTaskNames: async (replacements: Map<string, string>) => {
        const m = modelerRef.current;
        if (!m) return;
        const elementRegistry = m.get('elementRegistry');
        const modeling = m.get('modeling');
        let changed = false;
        elementRegistry.filter((el: any) => {
          const type = el.businessObject?.$type;
          return type && /task|subProcess/i.test(type);
        }).forEach((el: any) => {
          const currentName = el.businessObject.name || '';
          const newName = replacements.get(currentName);
          if (newName && newName !== currentName) {
            modeling.updateProperties(el, { name: newName });
            changed = true;
          }
        });
        if (changed) {
          const { xml: updated } = await m.saveXML({ format: true });
          onXmlChange?.(updated);
          // Re-validate task colors
          await validateAndColorTasks(m);
        }
      },
    }));

    // Initialize the modeler once
    useEffect(() => {
      if (!canvasRef.current) return;

      const modeler = new BpmnModeler({
        container: canvasRef.current,
        propertiesPanel: showProperties ? { parent: propertiesRef.current } : undefined,
        additionalModules: showProperties
          ? [BpmnPropertiesPanelModule, BpmnPropertiesProviderModule]
          : [],
        moddleExtensions: {
          bpmniq: bpmniqModdle,
        },
      });

      modelerRef.current = modeler;

      modeler.on('commandStack.changed', async () => {
        if (importingRef.current) return;
        onDirty?.();
        // Content may have moved/resized (new task, dragged lane, etc.) —
        // keep the canvas-anchored title banner(s) tracking the diagram's top.
        computeTitleAnchor();
        updateTitleScreenPosition();
        computeSectionAnchors();
        updateSectionScreenPositions();
        updateNoteScreenPositions();
        // Re-render the "+"/application overlays so a freshly-added task
        // (dragged from the palette, or pasted/copied) picks up its
        // "Add applications" affordance immediately — this used to only
        // happen on the next full diagram import, so a brand-new task with
        // zero applications had no visible way to get its first one.
        renderAppOverlaysRef.current();
        renderImpactOverlaysRef.current();
        renderOptimizerOverlaysRef.current();
        renderSoxOverlaysRef.current();
        renderSearchHighlightsRef.current();
      });

      // Keep the title banner(s) pinned to their diagram-space anchor as the
      // user pans/zooms the canvas.
      modeler.on('canvas.viewbox.changed', () => {
        updateTitleScreenPosition();
        updateSectionScreenPositions();
        updateNoteScreenPositions();
      });

      // Load valid task names for autocomplete
      getTaskNames().then((names) => {
        taskNamesRef.current = names;
        console.log('[BpmnEditor] Loaded', names.length, 'task names for autocomplete');
      }).catch((err) => { console.warn('[BpmnEditor] Failed to load task names:', err); });

      // ─── Application Overlay Helpers (reads/writes extensionElements) ──
      const OVERLAY_TYPE = 'task-apps';
      const COMPUTER_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`;

      /** Read app names from a task's extensionElements */
      function getTaskApps(bo: any): string[] {
        const exts = bo.extensionElements?.values || [];
        const container = exts.find((e: any) => e.$type === 'bpmniq:TaskApplications');
        if (!container) return [];
        return (container.applications || [])
          .flatMap((a: any) => splitStoredApplicationNames(String(a.name || a.correlationId || '')))
          .filter(Boolean);
      }
      getTaskAppsRef.current = getTaskApps;

      // SOX: which diagram a canvas element belongs to. Composite sections
      // namespace element ids as `${prefix}_${id}` (see diagramComposite.ts);
      // the first section is unprefixed.
      function soxDiagramIdForElement(elId: string): string | null {
        const sections = sectionTitlesRef.current;
        if (sections?.length) {
          const prefixed = sections
            .filter((section) => section.prefix && elId.startsWith(`${section.prefix}_`))
            .sort((a, b) => b.prefix.length - a.prefix.length)[0];
          return (prefixed || sections.find((section) => !section.prefix))?.diagramId || null;
        }
        return diagramIdRef.current || null;
      }
      function soxForElement(el: any): DiagramSoxControls | null {
        if (!soxEnabledRef.current) return null;
        const id = soxDiagramIdForElement(el.id);
        return id ? soxByDiagramRef.current[id] || null : null;
      }
      function supportForApp(el: any, appName: string): SupportApplicationSummary | null {
        if (!supportEnabledRef.current) return null;
        const id = soxDiagramIdForElement(el.id);
        const data = id ? supportByDiagramRef.current[id] : null;
        return data?.byApplication[String(appName || '').trim().toLowerCase()] || null;
      }

      /** Write app names into a task's extensionElements (mutates businessObject) */
      function setTaskApps(bo: any, appNames: string[], m: any) {
        const moddleInst = m.get('moddle');
        // Ensure extensionElements exists
        if (!bo.extensionElements) {
          bo.extensionElements = moddleInst.create('bpmn:ExtensionElements', { values: [] });
          bo.extensionElements.$parent = bo;
        }
        // Remove existing TaskApplications
        bo.extensionElements.values = (bo.extensionElements.values || []).filter(
          (e: any) => e.$type !== 'bpmniq:TaskApplications'
        );
        // Add new one if apps exist
        if (appNames.length) {
          const apps = appNames.flatMap((name) => splitStoredApplicationNames(name)).map((name) => {
            const match = findApplicationReference(name);
            const app = moddleInst.create('bpmniq:Application', {
              name,
              correlationId: match?.correlationId || null,
              acronym: match?.acronym || null,
            });
            return app;
          });
          const container = moddleInst.create('bpmniq:TaskApplications', { applications: apps });
          container.$parent = bo.extensionElements;
          apps.forEach((a: any) => { a.$parent = container; });
          bo.extensionElements.values.push(container);
        }
      }

      function renderAppOverlays(m: any) {
        const overlays = m.get('overlays');
        const elementRegistry = m.get('elementRegistry');
        // Remove existing app overlays
        elementRegistry.filter((el: any) => isActivityType(el.businessObject?.$type)).forEach((el: any) => {
          overlays.remove({ element: el.id, type: OVERLAY_TYPE });
        });

        // Build a map of task ID → app names from text annotations linked via associations
        const annotationAppMap = new Map<string, string[]>();
        const parsedAnnotationIds = new Set<string>();
        const parsedAssociationIds = new Set<string>();
        const allElements = elementRegistry.getAll();
        for (const el of allElements) {
          const bo = el.businessObject;
          if (bo?.$type === 'bpmn:Association' || bo?.$type === 'bpmn2:Association') {
            const srcRef = bo.sourceRef;
            const tgtRef = bo.targetRef;
            if (!srcRef || !tgtRef) continue;
            // sourceRef is annotation, targetRef is task
            const annBo = srcRef.$type?.includes('TextAnnotation') ? srcRef : tgtRef.$type?.includes('TextAnnotation') ? tgtRef : null;
            const taskBo = srcRef.$type?.includes('TextAnnotation') ? tgtRef : tgtRef.$type?.includes('TextAnnotation') ? srcRef : null;
            if (!annBo || !taskBo || !isActivityType(taskBo.$type)) continue;
            const text = annBo.text?.trim();
            if (!text || (text.includes('|') && text.includes(':'))) continue;
            const apps = text.split(',').map((s: string) => s.trim()).filter(Boolean);
            if (apps.length) {
              const taskId = taskBo.id || taskBo.$attrs?.id;
              const existing = annotationAppMap.get(taskId) || [];
              annotationAppMap.set(taskId, [...existing, ...apps]);
              parsedAnnotationIds.add(annBo.id || annBo.$attrs?.id);
              parsedAssociationIds.add(el.id);
            }
          }
        }

        // Hide parsed text annotations and their association connectors from the canvas
        const canvas = m.get('canvas');
        for (const annId of parsedAnnotationIds) {
          const annEl = elementRegistry.get(annId);
          if (annEl) {
            const gfx = canvas.getGraphics(annEl);
            if (gfx) gfx.style.display = 'none';
          }
        }
        for (const assocId of parsedAssociationIds) {
          const assocEl = elementRegistry.get(assocId);
          if (assocEl) {
            const gfx = canvas.getGraphics(assocEl);
            if (gfx) gfx.style.display = 'none';
          }
        }

        // Render overlays for tasks that have apps in their extensionElements OR linked annotations
        const tasks = elementRegistry.filter((el: any) => isActivityType(el.businessObject?.$type));
        for (const el of tasks) {
          let appNames = getTaskApps(el.businessObject);
          // Fallback: use apps from linked text annotations
          if (!appNames.length && annotationAppMap.has(el.id)) {
            appNames = annotationAppMap.get(el.id) || [];
          }
          if (!appNames.length) {
            // Show a "+" button so user can add apps
            const addBtn = document.createElement('div');
            addBtn.title = 'Add applications';
            addBtn.textContent = '+';
            addBtn.style.cssText = 'display:flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:#e6f4ff;color:#1677ff;border:1px solid #91caff;cursor:pointer;font-size:14px;font-weight:bold;font-family:"IBM Plex Sans",Arial,sans-serif;line-height:1;';
            addBtn.addEventListener('mouseenter', () => { addBtn.style.background = '#bae0ff'; });
            addBtn.addEventListener('mouseleave', () => { addBtn.style.background = '#e6f4ff'; });
            addBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              showAppPopover(el, m);
            });
            addBtn.addEventListener('contextmenu', (e) => {
              e.preventDefault();
              e.stopPropagation();
              showAppPopover(el, m);
            });
            overlays.add(el.id, OVERLAY_TYPE, {
              position: { bottom: -4, left: 0 },
              html: addBtn,
            });
            continue;
          }
          const html = document.createElement('div');
          html.className = 'task-app-overlay';
          html.style.cssText = 'display:flex;flex-direction:column;gap:1px;padding:2px 0;cursor:pointer;font-family:"IBM Plex Sans",Arial,sans-serif;';
          const validSet = buildExactApplicationIdentifierSet(allApplicationsRef.current);
          const byApp = impactByApplicationNameRef.current;
          for (const appName of appNames) {
            const isValid = validSet.has(normalizeApplicationLookupValue(appName));
            const displayName = getAppDisplayName(appName);
            const applicationMeta = allApplicationsRef.current.find((app) => [app.correlationId, app.acronym, app.name]
              .map((candidate) => normalizeApplicationLookupValue(candidate))
              .includes(normalizeApplicationLookupValue(appName))) || null;
            // Process Change Radar: Jira issues that named this application,
            // resolved the same way renderImpactOverlays resolves them for
            // the task-level badge. Empty outside the Radar view (byApp is
            // undefined there).
            const appIssues = byApp?.[normalizeImpactName(appName)] || [];
            const hasAppImpact = appIssues.length > 0;
            const appHasOverdue = appIssues.some((issue) => issue.isOverdue);
            const row = document.createElement('div');
            row.title = [
              `Application: ${displayName}`,
              applicationMeta?.correlationId ? `Correlation ID: ${applicationMeta.correlationId}` : null,
              applicationMeta?.acronym ? `Acronym: ${applicationMeta.acronym}` : null,
              'Click for application details',
              hasAppImpact ? `${appIssues.length} Jira issue${appIssues.length === 1 ? '' : 's'}: click the count to open them` : null,
            ].filter(Boolean).join('\n');
            row.style.cssText = `display:flex;align-items:center;gap:3px;white-space:nowrap;cursor:pointer;padding:1px 3px;border-radius:3px;${hasAppImpact ? `background:${appHasOverdue ? '#fff1f0' : '#fffbe6'};border:1px solid ${appHasOverdue ? '#ffa39e' : '#ffe58f'};` : ''}`;
            row.addEventListener('mouseenter', () => { row.style.background = hasAppImpact ? (appHasOverdue ? '#ffd8d6' : '#fff1b8') : '#f0f5ff'; });
            row.addEventListener('mouseleave', () => { row.style.background = hasAppImpact ? (appHasOverdue ? '#fff1f0' : '#fffbe6') : 'transparent'; });
            row.addEventListener('click', (e) => {
              // A left click always opens the application's details in the
              // right column, on every canvas. Jira issues (Process Change
              // Radar) open from the count badge or from the details card.
              e.stopPropagation();
              // Every task on this canvas that uses the same application.
              const appKey = normalizeApplicationLookupValue(appName);
              const usedByTasks = Array.from(new Set<string>(
                elementRegistry
                  .filter((other: any) => isActivityType(other.businessObject?.$type))
                  .filter((other: any) => getTaskApps(other.businessObject).some((name) => normalizeApplicationLookupValue(name) === appKey))
                  .map((other: any) => String(other.businessObject?.name || other.id)),
              ));
              selectApplicationRef.current({
                name: appName,
                taskName: el.businessObject.name || el.id,
                taskId: el.id,
                usedByTasks,
                soxControls: appSox,
                vendorSupport: supportForApp(el, appName),
              });
            });
            row.addEventListener('contextmenu', (e) => {
              e.preventDefault();
              e.stopPropagation();
              showAppActionMenu(appName, el, m, e.clientX, e.clientY, applicationMeta);
            });
            const icon = document.createElement('span');
            icon.innerHTML = COMPUTER_ICON;
            icon.style.cssText = `display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;color:${isValid ? '#0284c7' : DARK_ORANGE};flex-shrink:0;`;
            const label = document.createElement('span');
            appendSearchHighlightedText(label, displayName, searchTermRef.current);
            label.style.cssText = `font-size:9px;color:${isValid ? '#0284c7' : DARK_ORANGE};line-height:1.1;overflow:hidden;text-overflow:ellipsis;max-width:120px;`;
            row.appendChild(icon);
            row.appendChild(label);
            // SOX: application-level IT general controls for this app.
            const appSox = soxForElement(el)?.byApplicationName[normalizeImpactName(appName)] || [];
            if (appSox.length) {
              const shield = document.createElement('span');
              shield.innerHTML = SOX_SHIELD_SVG(11, SOX_COLOR);
              shield.title = soxSummaryTitle(appSox);
              shield.style.cssText = `display:inline-flex;align-items:center;gap:1px;padding:0 3px 0 2px;height:14px;border-radius:7px;background:${SOX_BG};border:1px solid ${appSox.some((c) => c.auditRisk === 'High') ? '#ff7875' : SOX_BORDER};color:${SOX_COLOR};font-size:9px;font-weight:700;line-height:1;flex-shrink:0;cursor:pointer;`;
              const shieldCount = document.createElement('span');
              shieldCount.textContent = String(appSox.length);
              shield.appendChild(shieldCount);
              const appDot = soxDeviationDotHtml(appSox, 12);
              if (appDot) shield.appendChild(appDot);
              shield.addEventListener('click', (e) => {
                e.stopPropagation();
                openSoxPanelRef.current(displayName, 'Application · IT general controls', appSox);
              });
              row.appendChild(shield);
            }
            // Vendor support: only when the app needs attention (amber/red), to keep rows quiet.
            const appSupport = supportForApp(el, appName);
            if (appSupport && (appSupport.rating === 'red' || appSupport.rating === 'amber') && appSupport.checkpoints) {
              const rating = appSupport.rating as SupportRating;
              const now = appSupport.checkpoints[0];
              const chip = document.createElement('span');
              chip.innerHTML = SUPPORT_ICON_SVG(10, SUPPORT_COLOR[rating]);
              chip.title = `${supportSummaryTitle(appSupport, `Vendor support · ${displayName}`)}\nClick for details`;
              chip.style.cssText = `display:inline-flex;align-items:center;gap:2px;padding:0 4px 0 3px;height:14px;border-radius:7px;background:${SUPPORT_BG[rating]};border:1px solid ${SUPPORT_BORDER[rating]};color:${SUPPORT_COLOR[rating]};font-size:9px;font-weight:700;line-height:1;flex-shrink:0;cursor:pointer;`;
              const chipText = document.createElement('span');
              chipText.textContent = now.serversAffected || now.software ? pctText(now.serversPct) : '1y';
              chip.appendChild(chipText);
              row.appendChild(chip);
            }
            if (hasAppImpact) {
              const countBadge = document.createElement('span');
              countBadge.textContent = String(appIssues.length);
              countBadge.style.cssText = `display:inline-flex;align-items:center;justify-content:center;min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:${appHasOverdue ? '#ff4d4f' : '#faad14'};color:#fff;font-size:9px;font-weight:700;line-height:1;flex-shrink:0;cursor:pointer;`;
              countBadge.title = `${appIssues.length} Jira issue${appIssues.length === 1 ? '' : 's'}: click to open`;
              countBadge.addEventListener('click', (e) => {
                e.stopPropagation();
                onImpactIndicatorClickRef.current?.(appIssues, { elementType: 'task', elementName: displayName });
              });
              row.appendChild(countBadge);
            }
            html.appendChild(row);
          }
          html.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            showAppPopover(el, m);
          });
          overlays.add(el.id, OVERLAY_TYPE, {
            position: { bottom: -4, left: 0 },
            html,
          });
        }
      }

      function removeAppPopover() {
        if (appPopoverRef.current) {
          appPopoverRef.current.remove();
          appPopoverRef.current = null;
        }
      }

      function removeAppActionMenu() {
        if (appActionMenuRef.current) {
          appActionMenuRef.current.remove();
          appActionMenuRef.current = null;
        }
      }

      function showAppActionMenu(appName: string, element: any, m: any, clientX: number, clientY: number, appMeta?: ApplicationItem | null) {
        removeAppActionMenu();
        const resolvedMeta = appMeta || getAppMeta(appName);
        const displayName = resolvedMeta ? getPreferredApplicationDisplayName(resolvedMeta, appName) : getAppDisplayName(appName);

        const menu = document.createElement('div');
        menu.style.cssText = `
          position: fixed;
          left: ${clientX}px;
          top: ${clientY}px;
          z-index: 100000;
          min-width: 180px;
          background: #fff;
          border: 1px solid #d9d9d9;
          border-radius: 8px;
          box-shadow: 0 6px 16px rgba(0,0,0,.15);
          padding: 6px;
          font-family: 'IBM Plex Sans', Arial, sans-serif;
          font-size: 12px;
        `;

        const title = document.createElement('div');
        title.textContent = displayName;
        title.style.cssText = 'padding:6px 8px;color:#6b7280;border-bottom:1px solid #f0f0f0;margin-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        menu.appendChild(title);

        const makeItem = (label: string, onClick: () => void) => {
          const item = document.createElement('div');
          item.textContent = label;
          item.style.cssText = 'padding:6px 8px;border-radius:6px;cursor:pointer;';
          item.addEventListener('mouseenter', () => { item.style.background = '#f0f5ff'; });
          item.addEventListener('mouseleave', () => { item.style.background = 'transparent'; });
          item.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            removeAppActionMenu();
            onClick();
          });
          return item;
        };

        menu.appendChild(makeItem('Edit applications', () => showAppPopover(element, m)));
        for (const componentType of linkedComponentTypesRef.current) {
          menu.appendChild(makeItem(componentType, () => { void loadLinkedRecordsForApp(componentType, appName, element.id, resolvedMeta); }));
        }

        document.body.appendChild(menu);
        appActionMenuRef.current = menu;

        const closeOnOutside = (ev: MouseEvent) => {
          if (!menu.contains(ev.target as Node)) {
            removeAppActionMenu();
            document.removeEventListener('mousedown', closeOnOutside, true);
          }
        };
        setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
      }

      function showAppPopover(element: any, m: any) {
        removeAppPopover();
        const canvas = m.get('canvas');
        const viewbox = canvas.viewbox();
        const containerRect = canvas.getContainer().getBoundingClientRect();
        const ex = (element.x + element.width / 2 - viewbox.x) * viewbox.scale + containerRect.left;
        const ey = (element.y + element.height - viewbox.y) * viewbox.scale + containerRect.top + 8;

        const bo = element.businessObject;
        const availableApps = allApplicationsRef.current
          .map((app) => {
            const identifier = getPreferredApplicationIdentifier(app);
            if (!identifier) return null;
            return {
              app,
              identifier,
              displayName: getPreferredApplicationDisplayName(app, identifier),
            };
          })
          .filter((entry): entry is { app: ApplicationItem; identifier: string; displayName: string } => !!entry);
        const availableAppOptions = (() => {
          const options = new Map<string, { identifier: string; displayName: string; secondaryText: string }>();

          for (const appName of allAppNamesRef.current) {
            const identifier = String(appName || '').trim();
            if (!identifier) continue;
            const key = normalizeApplicationLookupValue(identifier);
            if (!key || options.has(key)) continue;
            options.set(key, {
              identifier,
              displayName: getAppDisplayName(identifier),
              secondaryText: '',
            });
          }

          for (const entry of availableApps) {
            const key = normalizeApplicationLookupValue(entry.identifier);
            if (!key) continue;
            options.set(key, {
              identifier: entry.identifier,
              displayName: entry.displayName,
              secondaryText: [
                (entry.app as any).acronym,
                (entry.app as any).correlationId,
              ].filter(Boolean).join(' • '),
            });
          }

          return Array.from(options.values());
        })();

        const popover = document.createElement('div');
        popover.className = 'task-app-popover';
        popover.style.cssText = `
          position:fixed; left:${ex}px; top:${ey}px; transform:translateX(-50%);
          z-index:99999; background:white; border:1px solid #d9d9d9; border-radius:8px;
          box-shadow:0 6px 16px rgba(0,0,0,.12); padding:8px; min-width:220px; max-width:300px;
          font-family:'IBM Plex Sans',Arial,sans-serif; font-size:12px;
        `;

        const title = document.createElement('div');
        title.textContent = 'Applications';
        title.style.cssText = 'font-weight:600;margin-bottom:6px;color:#333;font-size:13px;';
        popover.appendChild(title);

        const assignedDiv = document.createElement('div');
        assignedDiv.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;min-height:24px;';

        function rebuildAssigned() {
          assignedDiv.innerHTML = '';
          const apps = getTaskApps(bo);
          if (!apps.length) {
            assignedDiv.innerHTML = '<span style="color:#999;font-style:italic;">No applications assigned</span>';
            return;
          }
          const validAppSet = buildExactApplicationIdentifierSet(allApplicationsRef.current);
          for (const appName of apps) {
            const isValid = validAppSet.has(normalizeApplicationLookupValue(appName));
            const displayName = getAppDisplayName(appName);
            const applicationMeta = allApplicationsRef.current.find((app) => [app.correlationId, app.acronym, app.name]
              .map((candidate) => normalizeApplicationLookupValue(candidate))
              .includes(normalizeApplicationLookupValue(appName))) || null;
            const tag = document.createElement('span');
            tag.title = [
              `Application: ${displayName}`,
              applicationMeta?.correlationId ? `Correlation ID: ${applicationMeta.correlationId}` : null,
              applicationMeta?.acronym ? `Acronym: ${applicationMeta.acronym}` : null,
            ].filter(Boolean).join('\n');
            tag.style.cssText = isValid
              ? 'display:inline-flex;align-items:center;gap:3px;padding:2px 6px;background:#eff6ff;color:#0284c7;border:1px solid #93c5fd;border-radius:4px;font-size:11px;'
              : `display:inline-flex;align-items:center;gap:3px;padding:2px 6px;background:#fff7e6;color:${DARK_ORANGE};border:1px solid ${DARK_ORANGE};border-radius:4px;font-size:11px;`;
            tag.innerHTML = COMPUTER_ICON + ' ' + displayName;
            const x = document.createElement('span');
            x.textContent = '×';
            x.style.cssText = 'cursor:pointer;margin-left:2px;color:#ff4d4f;font-weight:bold;font-size:13px;line-height:1;';
            x.addEventListener('click', (ev) => {
              ev.stopPropagation();
              const current = getTaskApps(bo).filter((n) => n !== appName);
              setTaskApps(bo, current, m);
              popoverDirtyRef.current = true;
              rebuildAssigned();
              // Re-query suggestions for the current text (renderList takes suggestions, not the query).
              void refreshTypeahead(searchInput.value);
              renderAppOverlays(m);
            });
            tag.appendChild(x);
            assignedDiv.appendChild(tag);
          }
        }
        rebuildAssigned();
        popover.appendChild(assignedDiv);

        const searchRow = document.createElement('div');
        searchRow.style.cssText = 'display:flex;gap:4px;align-items:center;';
        const searchInput = document.createElement('input');
        searchInput.placeholder = 'Type to search applications…';
        searchInput.style.cssText = 'flex:1;padding:4px 8px;border:1px solid #d9d9d9;border-radius:4px;font-size:12px;outline:none;';
        searchRow.appendChild(searchInput);
        popover.appendChild(searchRow);

        const list = document.createElement('div');
        list.style.cssText = 'max-height:180px;overflow-y:auto;margin-top:4px;border:1px solid #f0f0f0;border-radius:4px;';

        const typeaheadState = {
          requestId: 0,
          timer: undefined as ReturnType<typeof setTimeout> | undefined,
        };

        function resolveSuggestedApplication(value: string) {
          const normalizedValue = normalizeApplicationLookupValue(value);
          return availableApps.find((entry) => {
            const app = entry.app as any;
            return [
              entry.identifier,
              entry.displayName,
              app.name,
              app.acronym,
              app.correlationId,
            ].some((candidate) => normalizeApplicationLookupValue(candidate) === normalizedValue);
          }) || null;
        }

        function buildLocalSuggestions(query: string) {
          const normalizedQuery = normalizeApplicationLookupValue(query);
          const assigned = new Set(getTaskApps(bo).map((name) => normalizeApplicationLookupValue(name)));

          return availableAppOptions
            .filter((entry) => !assigned.has(normalizeApplicationLookupValue(entry.identifier)))
            .filter((entry) => {
              if (!normalizedQuery) return true;
              return [entry.displayName, entry.identifier, entry.secondaryText]
                .map((value) => normalizeApplicationLookupValue(value))
                .some((value) => value.includes(normalizedQuery));
            })
            .sort((a, b) => a.displayName.localeCompare(b.displayName))
            .slice(0, 20);
        }

        function addApplicationToTask(identifier: string) {
          const normalizedIdentifier = normalizeApplicationLookupValue(identifier);
          if (!normalizedIdentifier) return;

          const resolveReference = (value: string) => {
            const normalizedValue = normalizeApplicationLookupValue(value);
            if (!normalizedValue) return null;
            return allApplicationsRef.current.find((app) => [app.name, app.acronym, app.correlationId]
              .map((candidate) => normalizeApplicationLookupValue(candidate))
              .includes(normalizedValue)) || null;
          };

          const reference = resolveReference(identifier);
          const canonicalIdentifier = (reference && getPreferredApplicationIdentifier(reference)) || identifier;

          const candidateKeys = new Set<string>([
            normalizeApplicationLookupValue(canonicalIdentifier),
            normalizeApplicationLookupValue(identifier),
            normalizeApplicationLookupValue(reference?.name),
            normalizeApplicationLookupValue(reference?.acronym),
            normalizeApplicationLookupValue(reference?.correlationId),
          ].filter(Boolean) as string[]);

          const current = getTaskApps(bo);
          const existingKeys = new Set<string>();
          for (const appName of current) {
            existingKeys.add(normalizeApplicationLookupValue(appName));
            const existingRef = resolveReference(appName);
            if (existingRef) {
              existingKeys.add(normalizeApplicationLookupValue(existingRef.name));
              existingKeys.add(normalizeApplicationLookupValue(existingRef.acronym));
              existingKeys.add(normalizeApplicationLookupValue(existingRef.correlationId));
            }
          }

          const exists = Array.from(candidateKeys).some((key) => key && existingKeys.has(key));
          if (exists) return;

          setTaskApps(bo, [...current, canonicalIdentifier], m);
          popoverDirtyRef.current = true;
          rebuildAssigned();
          void refreshTypeahead(searchInput.value);
          renderAppOverlays(m);
          // Persist immediately so add actions are not lost if the popover closes unexpectedly.
          void triggerXmlChange(m);
        }

        function renderList(suggestions: Array<{ identifier: string; displayName: string; secondaryText: string; frequency?: number }>) {
          list.innerHTML = '';
          if (!suggestions.length) {
            list.innerHTML = '<div style="padding:4px 8px;color:#999;">Type to search applications</div>';
            return;
          }
          for (const match of suggestions) {
            const row = document.createElement('div');
            row.style.cssText = 'padding:5px 8px;cursor:pointer;display:flex;align-items:center;gap:8px;';
            row.addEventListener('mouseenter', () => { row.style.background = '#f0f0ff'; });
            row.addEventListener('mouseleave', () => { row.style.background = 'white'; });
            row.addEventListener('click', (ev) => {
              ev.stopPropagation();
              addApplicationToTask(match.identifier);
            });
            const textWrap = document.createElement('div');
            textWrap.style.cssText = 'min-width:0;flex:1;display:flex;flex-direction:column;gap:1px;';
            const title = document.createElement('div');
            title.textContent = match.displayName;
            title.style.cssText = 'font-size:12px;color:#1f2937;line-height:1.2;overflow:hidden;text-overflow:ellipsis;';
            textWrap.appendChild(title);
            const subline = document.createElement('div');
            const sourceBits = [match.secondaryText, match.frequency ? `${match.frequency} matches` : ''].filter(Boolean);
            subline.textContent = sourceBits.join(' • ');
            subline.style.cssText = 'font-size:10px;color:#6b7280;line-height:1.2;overflow:hidden;text-overflow:ellipsis;';
            if (subline.textContent) textWrap.appendChild(subline);

            const addButton = document.createElement('button');
            addButton.textContent = 'Add';
            addButton.type = 'button';
            addButton.style.cssText = 'flex:0 0 auto;padding:2px 8px;border:1px solid #93c5fd;background:#eff6ff;color:#0284c7;border-radius:4px;font-size:11px;cursor:pointer;';
            addButton.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              addApplicationToTask(match.identifier);
            });

            row.appendChild(textWrap);
            row.appendChild(addButton);
            list.appendChild(row);
          }
        }

        async function refreshTypeahead(query: string) {
          const term = query.trim();
          const requestId = ++typeaheadState.requestId;
          const localMatches = buildLocalSuggestions(term);
          renderList(localMatches);

          if (!term) return;

          const componentCandidates = ['application', 'Application', 'applications', 'Applications', null];
          let backendSuggestions: Array<{ value: string; frequency?: number; componentNames?: string[] }> = [];

          for (const componentName of componentCandidates) {
            try {
              const params = new URLSearchParams({
                neighborhoodName: 'System Components',
                prefix: term,
                limit: '20',
                indexMode: 'data',
              });
              if (componentName) params.set('componentName', componentName);

              const response = await fetch(`/api/custom-factories/search/typeahead?${params.toString()}`);
              if (!response.ok) continue;
              const data = await response.json();
              const nextSuggestions = Array.isArray(data.suggestions) ? data.suggestions : [];
              const filteredSuggestions = nextSuggestions.filter((item: any) => {
                const componentNames = Array.isArray(item?.componentNames) ? item.componentNames : [];
                return componentNames.some((name: string) => normalizeApplicationLookupValue(name).includes('application'));
              });

              if (filteredSuggestions.length) {
                backendSuggestions = filteredSuggestions;
                break;
              }
            } catch {
              // Try the next component name fallback.
            }
          }

          if (requestId !== typeaheadState.requestId) return;

          if (!backendSuggestions.length) return;

          const merged = new Map<string, { identifier: string; displayName: string; secondaryText: string; frequency?: number }>();
          for (const local of localMatches) {
            merged.set(normalizeApplicationLookupValue(local.identifier), local);
          }
          for (const suggestion of backendSuggestions) {
            const raw = String(suggestion.value || '').trim();
            if (!raw) continue;
            const resolved = resolveSuggestedApplication(raw);
            const identifier = resolved?.identifier || raw;
            const key = normalizeApplicationLookupValue(identifier);
            if (!key || merged.has(key)) continue;
            merged.set(key, {
              identifier,
              displayName: resolved?.displayName || raw,
              secondaryText: [
                resolved ? (resolved.app as any).acronym : null,
                resolved ? (resolved.app as any).correlationId : null,
              ].filter(Boolean).join(' • '),
              frequency: suggestion.frequency,
            });
          }

          renderList(Array.from(merged.values()).slice(0, 20));
        }

        renderList(buildLocalSuggestions(''));
        popover.appendChild(list);

        if (!availableAppOptions.length) {
          list.innerHTML = '<div style="padding:4px 8px;color:#999;">Loading applications...</div>';
          void loadApplicationCatalog().then((catalogApps) => {
            if (appPopoverRef.current !== popover) return;
            const catalogOptions = new Map<string, { identifier: string; displayName: string; secondaryText: string }>();
            for (const app of catalogApps) {
              const identifier = getPreferredApplicationIdentifier(app) || String(app?.name || '').trim();
              if (!identifier) continue;
              const key = normalizeApplicationLookupValue(identifier);
              if (!key || catalogOptions.has(key)) continue;
              catalogOptions.set(key, {
                identifier,
                displayName: getPreferredApplicationDisplayName(app, identifier),
                secondaryText: [app.acronym, app.correlationId].filter(Boolean).join(' • '),
              });
            }
            for (const option of catalogOptions.values()) {
              availableAppOptions.push(option);
            }
            const currentValue = searchInput.value;
            if (currentValue.trim()) {
              void refreshTypeahead(currentValue);
            } else {
              renderList(buildLocalSuggestions(''));
            }
          });
        }

        searchInput.addEventListener('input', () => {
          if (typeaheadState.timer) clearTimeout(typeaheadState.timer);
          typeaheadState.timer = setTimeout(() => {
            void refreshTypeahead(searchInput.value);
          }, 200);
        });

        const closeHandler = (ev: MouseEvent) => {
          if (!popover.contains(ev.target as Node)) {
            removeAppPopover();
            document.removeEventListener('mousedown', closeHandler);
            if (popoverDirtyRef.current) {
              popoverDirtyRef.current = false;
              triggerXmlChange(m);
            }
          }
        };
        setTimeout(() => document.addEventListener('mousedown', closeHandler), 0);

        document.body.appendChild(popover);
        appPopoverRef.current = popover;
        searchInput.focus();
        void refreshTypeahead('');
      }

      /** Notify parent of XML change after modifying extension elements */
      async function triggerXmlChange(m: any) {
        try {
          const { xml: updated } = await m.saveXML({ format: true });
          onXmlChange?.(updated);
        } catch { /* ignore */ }
      }

      // ─── Process Change Radar: impact indicator overlays ────────────
      // A small count badge on every task that has one of its applications
      // named by a not-yet-Done Jira issue (see impactByApplicationName
      // prop). Business Process Flow-linked issues have no task-level
      // anchor — they badge the diagram's own title banner instead (see the
      // impactByDiagramId-driven badges in the JSX below). Reads from refs
      // (impactByApplicationNameRef/onImpactIndicatorClickRef) rather than
      // the props directly, since this closure is captured once at mount but
      // the Process Change Radar data arrives asynchronously after that.
      const IMPACT_OVERLAY_TYPE = 'impact-indicator';
      function renderImpactOverlays(m: any) {
        try {
          const overlays = m.get('overlays');
          const elementRegistry = m.get('elementRegistry');
          const tasks = elementRegistry.filter((el: any) => isActivityType(el.businessObject?.$type));
          tasks.forEach((el: any) => overlays.remove({ element: el.id, type: IMPACT_OVERLAY_TYPE }));

          const byApp = impactByApplicationNameRef.current;
          if (!byApp || !Object.keys(byApp).length) return;

          for (const el of tasks) {
            const bo = el.businessObject;
            const combined: any[] = [];
            const seenKeys = new Set<string>();
            const addAll = (list?: any[]) => {
              for (const issue of list || []) {
                if (seenKeys.has(issue.key)) continue;
                seenKeys.add(issue.key);
                combined.push(issue);
              }
            };
            for (const appName of getTaskApps(bo)) {
              addAll(byApp[normalizeImpactName(appName)]);
            }
            if (!combined.length) continue;

            const hasOverdue = combined.some((issue) => issue.isOverdue);
            const badge = document.createElement('div');
            badge.title = `${combined.length} Jira issue${combined.length === 1 ? '' : 's'} — click for details`;
            badge.textContent = String(combined.length);
            badge.style.cssText = `
              display:flex;align-items:center;justify-content:center;
              min-width:18px;height:18px;padding:0 4px;border-radius:9px;
              background:${hasOverdue ? '#ff4d4f' : '#faad14'};color:#fff;
              font-size:11px;font-weight:700;font-family:"IBM Plex Sans",Arial,sans-serif;
              border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,0.35);cursor:pointer;
            `;
            badge.addEventListener('click', (e) => {
              e.stopPropagation();
              onImpactIndicatorClickRef.current?.(combined, { elementType: 'task', elementName: bo.name || el.id });
            });
            overlays.add(el.id, IMPACT_OVERLAY_TYPE, { position: { top: -9, right: -9 }, html: badge });
          }
        } catch {
          // best-effort
        }
      }
      renderImpactOverlaysRef.current = () => renderImpactOverlays(modeler);

      const OPTIMIZER_OVERLAY_TYPE = 'optimizer-finding';
      const OPTIMIZER_OP_STYLE: Record<string, { color: string; label: string }> = {
        remove: { color: '#f5222d', label: '✕ Remove' },
        retarget_application: { color: '#1677ff', label: '⇄ Retarget' },
        add: { color: '#52c41a', label: '+ Add' },
        rename: { color: '#8c8c8c', label: '✎ Rename' },
      };
      // Process Optimizer: highlights the task(s) named in a proposal's
      // taskDiff directly on the canvas (see optimizerFindingByTaskName prop
      // doc comment for why this matches by name, not id). Only ever passed
      // on the What-If panel in Quantitative Modeling — the badge is
      // deliberately louder (labeled, not just a count) than the Jira impact
      // one above, since "highlight the proposed change" is the whole point
      // rather than a secondary signal.
      function renderOptimizerOverlays(m: any) {
        try {
          const overlays = m.get('overlays');
          const elementRegistry = m.get('elementRegistry');
          const tasks = elementRegistry.filter((el: any) => isActivityType(el.businessObject?.$type));
          tasks.forEach((el: any) => overlays.remove({ element: el.id, type: OPTIMIZER_OVERLAY_TYPE }));

          const byTaskName = optimizerFindingByTaskNameRef.current;
          if (!byTaskName || !Object.keys(byTaskName).length) return;

          for (const el of tasks) {
            const bo = el.businessObject;
            const finding = byTaskName[normalizeImpactName(bo.name)];
            if (!finding) continue;

            const style = OPTIMIZER_OP_STYLE[finding.op] || OPTIMIZER_OP_STYLE.rename;
            const badge = document.createElement('div');
            badge.title = `Process Optimizer — ${finding.reason}`;
            badge.textContent = style.label;
            badge.style.cssText = `
              display:flex;align-items:center;justify-content:center;
              padding:2px 8px;border-radius:10px;white-space:nowrap;
              background:${style.color};color:#fff;
              font-size:11px;font-weight:700;font-family:"IBM Plex Sans",Arial,sans-serif;
              border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4);cursor:pointer;
            `;
            badge.addEventListener('click', (e) => {
              e.stopPropagation();
              onOptimizerFindingClickRef.current?.(finding, bo.name || el.id);
            });
            overlays.add(el.id, OPTIMIZER_OVERLAY_TYPE, { position: { top: -12, left: -6 }, html: badge });
          }
        } catch {
          // best-effort
        }
      }
      renderOptimizerOverlaysRef.current = () => renderOptimizerOverlays(modeler);

      // Diagrams tab type-ahead: mark every task whose name contains the term
      // (see the .search-hit rule in index.css). Application rows highlight
      // their own matching text in renderAppOverlays.
      function renderSearchHighlights(m: any) {
        try {
          const canvas = m.get('canvas');
          const term = searchTermRef.current;
          m.get('elementRegistry')
            .filter((el: any) => isActivityType(el.businessObject?.$type))
            .forEach((el: any) => {
              canvas.removeMarker(el.id, SEARCH_HIT_MARKER);
              if (textMatchesSearch(el.businessObject?.name, term)) canvas.addMarker(el.id, SEARCH_HIT_MARKER);
            });
        } catch {
          // best-effort
        }
      }
      renderSearchHighlightsRef.current = () => renderSearchHighlights(modeler);

      // SOX: shield + count on every task with task-level (business process,
      // application, interface) controls. Matched by task name within the
      // task's own diagram — see the for-diagram route. A red ring marks a
      // task carrying at least one high-audit-risk control.
      const SOX_OVERLAY_TYPE = 'sox-controls';
      function renderSoxOverlays(m: any) {
        try {
          const overlays = m.get('overlays');
          const elementRegistry = m.get('elementRegistry');
          const tasks = elementRegistry.filter((el: any) => isActivityType(el.businessObject?.$type));
          tasks.forEach((el: any) => overlays.remove({ element: el.id, type: SOX_OVERLAY_TYPE }));
          if (!soxEnabledRef.current) return;

          for (const el of tasks) {
            const bo = el.businessObject;
            const controls = soxForElement(el)?.byTaskName[normalizeImpactName(bo.name)] || [];
            if (!controls.length) continue;
            const hasHigh = controls.some((c) => c.auditRisk === 'High');
            const badge = document.createElement('div');
            badge.className = 'sox-control-badge';
            badge.title = soxSummaryTitle(controls);
            badge.innerHTML = SOX_SHIELD_SVG(12, '#fff');
            const count = document.createElement('span');
            count.textContent = String(controls.length);
            badge.appendChild(count);
            const taskDot = soxDeviationDotHtml(controls);
            if (taskDot) badge.appendChild(taskDot);
            badge.style.cssText = `
              display:flex;align-items:center;gap:2px;height:20px;padding:0 6px 0 4px;border-radius:10px;
              background:${SOX_COLOR};color:#fff;
              font-size:11px;font-weight:700;font-family:"IBM Plex Sans",Arial,sans-serif;
              border:2px solid ${hasHigh ? '#ff4d4f' : '#fff'};box-shadow:0 1px 3px rgba(0,0,0,0.35);cursor:pointer;
            `;
            badge.addEventListener('click', (e) => {
              e.stopPropagation();
              const flowName = controls[0]?.scope?.businessFlows?.[0]?.name;
              openSoxPanelRef.current(bo.name || el.id, `Task${flowName ? ` · ${flowName}` : ''}`, controls);
            });
            overlays.add(el.id, SOX_OVERLAY_TYPE, { position: { top: -11, right: 16 }, html: badge });
          }
        } catch {
          // best-effort
        }
      }
      renderSoxOverlaysRef.current = () => renderSoxOverlays(modeler);

      // Store reference so XML-import effect can call it
      renderAppOverlaysRef.current = () => renderAppOverlays(modeler);

      // Track element selection – show task link when a task/activity is clicked
      modeler.on('element.click', (event: any) => {
        onCapabilityBack?.();
        setSelectedApp(null);
        setSoxPanel(null);
        setDiagramSelected(false);
        const el = event.element;
        const boType = el?.businessObject?.$type || '';
        if (el && isActivityType(boType)) {
          const task = { name: el.businessObject.name || '', id: el.id };
          setSelectedTask(task);
          setSelectedLane(null);
          onTaskSelect?.(task.name ? task : null);
        } else if (boType === 'bpmn:Lane' || boType === 'bpmn2:Lane') {
          setSelectedTask(null);
          onTaskSelect?.(null);
          const laneName = (el.businessObject.name || '').trim();
          setSelectedLane(laneName ? { name: laneName, id: el.id } : null);
        } else {
          setSelectedTask(null);
          setSelectedLane(null);
          onTaskSelect?.(null);
        }
      });

      // Right-click on tasks opens direct editing (shows task name autocomplete)
      // Right-click on lanes shows actor dropdown directly (no direct editing)
      modeler.on('element.contextmenu', (event: any) => {
        const element = event.element;
        const boType = element?.businessObject?.$type || '';
        if (isActivityType(boType)) {
          event.originalEvent?.preventDefault();
          const directEditing = modeler.get('directEditing');
          directEditing.activate(element);
        } else if (boType === 'bpmn:Lane' || boType === 'bpmn2:Lane') {
          event.originalEvent?.preventDefault();
          // Show actor dropdown directly without activating direct editing
          removeAutocomplete();
          const canvas = modeler.get('canvas');
          const container = canvas.getContainer();
          const gfx = container.querySelector(`[data-element-id="${element.id}"]`);
          if (!gfx) return;
          const rect = gfx.getBoundingClientRect();

          const dropdown = document.createElement('div');
          dropdown.className = 'task-autocomplete';
          dropdown.style.cssText = `
            position: fixed;
            top: ${rect.top + 20}px;
            left: ${rect.left + 40}px;
            width: 220px;
            z-index: 99999;
            max-height: 200px; overflow-y: auto; background: white;
            border: 1px solid #d9d9d9; border-radius: 4px;
            box-shadow: 0 4px 12px rgba(0,0,0,.15);
            font-family: 'IBM Plex Sans', Arial, sans-serif; font-size: 12px;
          `;
          document.body.appendChild(dropdown);
          autocompleteRef.current = dropdown;

          const namesList = actorNamesRef.current;
          const currentName = (element.businessObject?.name || '').toLowerCase();
          for (const pName of namesList.slice(0, 20)) {
            const item = document.createElement('div');
            item.textContent = pName;
            const isCurrent = pName.toLowerCase() === currentName;
            item.style.cssText = `padding:6px 10px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${isCurrent ? 'font-weight:bold;background:#f0f0ff;' : ''}`;
            item.addEventListener('mouseenter', () => { if (!isCurrent) item.style.background = '#f0f0ff'; });
            item.addEventListener('mouseleave', () => { if (!isCurrent) item.style.background = 'white'; });
            item.addEventListener('mousedown', (e) => {
              e.preventDefault();
              e.stopPropagation();
              removeAutocomplete();
              try {
                const elementRegistry = modeler.get('elementRegistry');
                const laneEl = elementRegistry.get(element.id);
                console.log('[BpmnEditor] Lane rename:', element.id, '→', pName, 'element found:', !!laneEl);
                if (laneEl) {
                  // Directly mutate the business object name
                  laneEl.businessObject.name = pName;
                  // Fire element.changed so the renderer redraws the label
                  const eventBus = modeler.get('eventBus');
                  eventBus.fire('element.changed', { element: laneEl });
                  // Export updated XML and push to parent state (triggers reimport)
                  modeler.saveXML({ format: true }).then(({ xml: updated }: any) => {
                    onXmlChange?.(updated);
                  });
                }
                validateLaneActors(modeler);
              } catch (err) {
                console.error('[BpmnEditor] Lane rename failed:', err);
              }
            });
            dropdown.appendChild(item);
          }

          // Close dropdown on outside click
          const closeHandler = (ev: MouseEvent) => {
            if (!dropdown.contains(ev.target as Node)) {
              removeAutocomplete();
              document.removeEventListener('mousedown', closeHandler, true);
            }
          };
          setTimeout(() => document.addEventListener('mousedown', closeHandler, true), 0);
        }
      });

      // Intercept direct editing on task elements to show autocomplete
      modeler.on('directEditing.activate', (event: any) => {
        const element = event.active?.element || event.element;
        const boType = element?.businessObject?.$type || '';
        console.log('[BpmnEditor] directEditing.activate', boType);
        const isTask = isActivityType(boType);
        if (!isTask) return;

        // Wait for the contenteditable div to appear in the DOM
        setTimeout(() => {
          // Get the canvas container where direct editing parent is appended
          const container = modeler.get('canvas').getContainer();
          const parent = container.querySelector('.djs-direct-editing-parent') as HTMLElement;
          if (!parent) return;
          const contentEl = parent.querySelector('.djs-direct-editing-content') as HTMLElement;
          if (!contentEl) return;

          // Create autocomplete dropdown as a fixed overlay (avoids layout shift)
          removeAutocomplete();
          const dropdown = document.createElement('div');
          dropdown.className = 'task-autocomplete';
          const parentRect = parent.getBoundingClientRect();
          dropdown.style.cssText = `
            position: fixed;
            top: ${parentRect.bottom}px;
            left: ${parentRect.left}px;
            width: ${Math.max(parentRect.width, 200)}px;
            z-index: 99999;
            max-height: 180px; overflow-y: auto; background: white;
            border: 1px solid #d9d9d9; border-radius: 0 0 4px 4px;
            box-shadow: 0 4px 12px rgba(0,0,0,.15);
            font-family: 'IBM Plex Sans', Arial, sans-serif; font-size: 12px;
          `;
          document.body.appendChild(dropdown);
          autocompleteRef.current = dropdown;

          const renderOptions = (filter: string) => {
            const lc = filter.toLowerCase().trim();
            const namesList = taskNamesRef.current;
            const matches = lc
              ? namesList.filter((n) => n.toLowerCase().includes(lc)).slice(0, 15)
              : namesList.slice(0, 15);
            dropdown.innerHTML = '';
            if (!matches.length) {
              dropdown.innerHTML = `<div style="padding:4px 8px;color:#999;">No matching tasks</div>`;
              return;
            }
            for (const name of matches) {
              const item = document.createElement('div');
              item.textContent = name;
              item.style.cssText = 'padding:4px 8px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
              item.addEventListener('mouseenter', () => { item.style.background = '#f0f0ff'; });
              item.addEventListener('mouseleave', () => { item.style.background = 'white'; });
              item.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                contentEl.textContent = name;
                contentEl.dispatchEvent(new Event('input', { bubbles: true }));
                setTimeout(() => {
                  const directEditing = modeler.get('directEditing');
                  directEditing.complete();
                  removeAutocomplete();
                }, 10);
              });
              dropdown.appendChild(item);
            }
          };

          renderOptions(contentEl.textContent || '');

          // Listen for input on contenteditable
          const inputHandler = () => renderOptions(contentEl.textContent || '');
          contentEl.addEventListener('input', inputHandler);

          // Prevent Enter from completing with invalid name
          contentEl.addEventListener('keydown', (e: Event) => {
            const ke = e as KeyboardEvent;
            if (ke.key === 'Enter') {
              const val = (contentEl.textContent || '').trim();
              const namesList = taskNamesRef.current;
              const isValid = namesList.some((n) => n.toLowerCase() === val.toLowerCase());
              if (!isValid) {
                ke.preventDefault();
                ke.stopPropagation();
              }
            }
          });
        }, 100);
      });

      modeler.on('directEditing.deactivate', () => {
        removeAutocomplete();
        // Re-validate colors immediately after any name edit
        validateAndColorTasks(modeler);
        validateLaneActors(modeler);
      });

      function removeAutocomplete() {
        if (autocompleteRef.current) {
          autocompleteRef.current.remove();
          autocompleteRef.current = null;
        }
      }

      return () => {
        removeAppActionMenu();
        removeAppPopover();
        removeAutocomplete();
        modeler.destroy();
        modelerRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Import XML only when a new diagram is loaded (triggered by importTrigger)
    useEffect(() => {
      const modeler = modelerRef.current;
      if (!modeler) return;
      const source = xmlRef.current || EMPTY_DIAGRAM;
      // Increment version to detect stale imports (prevents race condition)
      const version = ++importVersionRef.current;
      importingRef.current = true;
      modeler.importXML(source).then(async () => {
        // Abort if a newer import was started while this one was in progress
        if (importVersionRef.current !== version) return;
        // Guard: ensure modeler is still alive
        if (!modelerRef.current) return;
        // Hide any diagram-title textAnnotation baked into older saved XML
        // before fitting the viewport, so it doesn't skew the fit and isn't
        // shown alongside the new canvas-anchored title banner below.
        hideLegacyDiagramTitleAnnotation(modeler);
        shiftStartEventsClearOfLaneLabel(modeler);
        fitViewportWithTitleRoom(modeler);
        // Migrate text-annotation apps to extension elements
        migrateTextAnnotationApps(modeler);
        // Validate tasks against Task Factory
        await validateAndColorTasks(modeler);
        // Validate lane actors against Actor Factory
        validateLaneActors(modeler);
        // Render application overlays
        renderAppOverlaysRef.current();
        renderImpactOverlaysRef.current();
        renderOptimizerOverlaysRef.current();
        renderSoxOverlaysRef.current();
        renderSearchHighlightsRef.current();
        // Position the canvas-anchored title banner(s) for the freshly imported diagram
        computeTitleAnchor();
        updateTitleScreenPosition();
        computeSectionAnchors();
        updateSectionScreenPositions();
        updateNoteScreenPositions();
        // Surrounding panels (properties/search) can still be resizing right
        // after import — e.g. the properties panel mounting, a filter panel
        // animating in — so the fit above may have sized against a
        // not-yet-final container. Re-fit through a short settle window so
        // both the diagram and the title land correctly without the user
        // needing to click "fit to view" themselves.
        if (canvasRef.current) {
          const settleObserver = new ResizeObserver(() => {
            if (importVersionRef.current !== version || !modelerRef.current) return;
            fitViewportWithTitleRoom(modelerRef.current);
          });
          settleObserver.observe(canvasRef.current);
          setTimeout(() => settleObserver.disconnect(), 1500);
        }
        // Only now allow commandStack changes to propagate to parent
        importingRef.current = false;
      }).catch((err: Error) => {
        if (importVersionRef.current !== version) return;
        importingRef.current = false;
        console.error('[BpmnEditor] Import error:', err.message);
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [importTrigger]);

    // Re-render overlays when application reference data loads/changes.
    // Callers like ProcessChangeRadar only ever populate `allApplications`
    // (not `allApplicationNames`, which is autocomplete-only) — gate on
    // either so its late-arriving fetch still triggers a re-render.
    useEffect(() => {
      if ((allApplicationNames.length || allApplications.length) && modelerRef.current) {
        renderAppOverlaysRef.current();
      }
    }, [allApplicationNames, allApplications]);

    // Process Change Radar's Jira data arrives asynchronously after the
    // diagram itself has already imported — re-render impact badges once it
    // does (and whenever it's refetched). renderAppOverlays also depends on
    // it (per-application highlight/count on each task's app row), so both
    // need to re-run.
    useEffect(() => {
      if (!modelerRef.current) return;
      renderImpactOverlaysRef.current();
      renderAppOverlaysRef.current();
    }, [impactByApplicationName]);

    // Process Optimizer proposals load asynchronously (either right after a
    // fresh analysis run, or from a background fetch of a prior result) —
    // re-render the moment one arrives or changes, same reasoning as the
    // Jira impact effect above.
    useEffect(() => {
      if (!modelerRef.current) return;
      renderOptimizerOverlaysRef.current();
    }, [optimizerFindingByTaskName]);

    // Type-ahead text changed: refresh task markers and application-row text.
    useEffect(() => {
      if (!modelerRef.current) return;
      renderSearchHighlightsRef.current();
      renderAppOverlaysRef.current();
    }, [searchTerm]);

    // SOX controls arrive asynchronously after import — re-render the task
    // shields and the application rows (which carry the app-level shield).
    useEffect(() => {
      if (!modelerRef.current) return;
      renderSoxOverlaysRef.current();
      renderAppOverlaysRef.current();
    }, [soxByDiagram, soxEnabled]);

    // Vendor support arrives asynchronously too — redraw the application rows.
    useEffect(() => {
      if (!modelerRef.current) return;
      renderAppOverlaysRef.current();
    }, [supportByDiagram, supportEnabled]);

    // Re-validate task colors when task reference data changes
    useEffect(() => {
      if (allTaskNames.length && modelerRef.current) {
        validateAndColorTasks(modelerRef.current);
      }
    }, [allTaskNames]);

    // Re-validate lane actor colors when actor reference data changes
    useEffect(() => {
      if (allActorNames.length && modelerRef.current) {
        validateLaneActors(modelerRef.current);
      }
    }, [allActorNames]);

    /**
     * Migrate legacy text-annotation-based app lists to bpmniq extension elements.
     * Looks for textAnnotation→task associations where the annotation text is
     * a comma-separated list of application names. Converts them to
     * <bpmniq:taskApplications> inside the task's extensionElements.
     */
    function migrateTextAnnotationApps(m: any) {
      const elementRegistry = m.get('elementRegistry');
      const moddle = m.get('moddle');

      // Build a map: taskId -> textAnnotation text (from associations)
      const associations = elementRegistry.filter((el: any) => el.businessObject?.$type === 'bpmn:Association');
      const annotationToTask: Map<string, any> = new Map();

      for (const assocEl of associations) {
        const bo = assocEl.businessObject;
        const src = bo.sourceRef;
        const tgt = bo.targetRef;
        if (!src || !tgt) continue;
        // textAnnotation -> task
        if (src.$type === 'bpmn:TextAnnotation' && isActivityType(tgt.$type)) {
          annotationToTask.set(src.id, { annotation: src, task: tgt });
        }
        // task -> textAnnotation (reversed)
        if (tgt.$type === 'bpmn:TextAnnotation' && isActivityType(src.$type)) {
          annotationToTask.set(tgt.id, { annotation: tgt, task: src });
        }
      }

      const modeling = m.get('modeling');
      const toRemove: any[] = []; // elements to delete after migration

      let migrated = 0;
      for (const [annotationId, { annotation, task }] of annotationToTask.entries()) {
        const text = annotation.text?.trim();
        if (!text) continue;
        // Skip non-app annotations (title, date, etc.)
        if (text.length > 200) continue;

        // Parse comma-separated app names from the annotation
        const appNames = text.split(',').map((s: string) => s.trim()).filter(Boolean);
        if (!appNames.length) continue;

        // Check if this task already has bpmniq apps
        const existing = (task.extensionElements?.values || []).find((e: any) => e.$type === 'bpmniq:TaskApplications');

        if (existing) {
          const storedNames = (existing.applications || [])
            .flatMap((a: any) => splitStoredApplicationNames(a.name || a.correlationId || ''))
            .filter(Boolean);
          const mergedNames = mergeTaskApplicationNames(storedNames, appNames);

          if (mergedNames.length !== storedNames.length) {
            const mergedApps = mergedNames.map((name: string) => {
              const match = findApplicationReference(name);
              const app = moddle.create('bpmniq:Application', {
                name,
                correlationId: match?.correlationId || null,
                acronym: match?.acronym || null,
              });
              app.$parent = existing;
              return app;
            });
            existing.applications = mergedApps;
          }

          // Legacy text annotations have been absorbed into extension elements.
          const annotEl = elementRegistry.get(annotationId);
          if (annotEl) toRemove.push(annotEl);
          for (const assocEl of associations) {
            const bo = assocEl.businessObject;
            if (bo.sourceRef?.id === annotationId || bo.targetRef?.id === annotationId) {
              toRemove.push(assocEl);
            }
          }
          continue;
        }

        // Create extension elements
        if (!task.extensionElements) {
          task.extensionElements = moddle.create('bpmn:ExtensionElements', { values: [] });
          task.extensionElements.$parent = task;
        }
        const apps = appNames.flatMap((name: string) => splitStoredApplicationNames(name)).map((name: string) => {
          const match = findApplicationReference(name);
          const app = moddle.create('bpmniq:Application', {
            name,
            correlationId: match?.correlationId || null,
            acronym: match?.acronym || null,
          });
          return app;
        });
        const container = moddle.create('bpmniq:TaskApplications', { applications: apps });
        container.$parent = task.extensionElements;
        apps.forEach((a: any) => { a.$parent = container; });
        task.extensionElements.values.push(container);
        migrated++;

        // Collect annotation + its association for removal
        const annotEl = elementRegistry.get(annotationId);
        if (annotEl) toRemove.push(annotEl);
        // Find the association element linking this annotation
        for (const assocEl of associations) {
          const bo = assocEl.businessObject;
          if (bo.sourceRef?.id === annotationId || bo.targetRef?.id === annotationId) {
            toRemove.push(assocEl);
          }
        }
      }

      // Remove old text annotations and associations from the diagram
      if (toRemove.length) {
        for (const el of toRemove) {
          try { modeling.removeElements([el]); } catch { /* ignore */ }
        }
      }

      if (migrated > 0) {
        console.log(`[BpmnEditor] Migrated ${migrated} text annotations to extension elements`);
      }
    }

    // Validate task names against the Task Factory and color deviations
    async function validateAndColorTasks(modeler: any) {
      try {
        const elementRegistry = modeler.get('elementRegistry');

        // Find all task-type elements (Task, UserTask, ServiceTask, etc.)
        const taskElements = elementRegistry.filter((el: any) => {
          const bo = el.businessObject;
          return bo && bo.$type && isActivityType(bo.$type) && bo.name;
        });

        if (!taskElements.length) return;

        // Validate against the loaded Model Component Task names for the active scope.
        const validTaskSet = new Set(
          (taskNamesRef.current || [])
            .map((name) => String(name || '').toLowerCase().trim())
            .filter(Boolean)
        );
        const invalidSet = new Set<string>(
          taskElements
            .map((el: any) => String(el.businessObject.name || '').toLowerCase().trim())
            .filter((name: string) => name && !validTaskSet.has(name))
        );
        invalidTaskNamesRef.current = invalidSet;

        // Apply colors via SVG — does NOT touch commandStack, no undo history, no re-render
        for (const el of taskElements) {
          const name = el.businessObject.name.toLowerCase().trim();
          const gfx = elementRegistry.getGraphics(el);
          if (!gfx) continue;
          // Blue outline for all tasks (directly on SVG rect, not via modeling.setColor)
          const rect = gfx.querySelector('.djs-visual rect, .djs-visual path');
          if (rect) (rect as SVGElement).style.stroke = DEFAULT_STROKE;
          // Color the text label orange for invalid tasks
          const textGroup = gfx.querySelector('.djs-label') || gfx.querySelector('text');
          if (textGroup) {
            const texts = (textGroup as Element).tagName === 'text' ? [textGroup as SVGElement] : Array.from((textGroup as Element).querySelectorAll('text')) as SVGElement[];
            texts.forEach((t) => {
              t.style.fill = invalidSet.has(name) ? DARK_ORANGE : VALID_TASK_TEXT_BLUE;
            });
          }
        }
        // Color sequence flows, gateways, and events blue via SVG
        const flowElements = elementRegistry.filter((el: any) => {
          const t = el.businessObject?.$type;
          return t && (t.includes('Flow') || t.includes('Gateway') || t.includes('Event'));
        });
        for (const el of flowElements) {
          const gfx = elementRegistry.getGraphics(el);
          if (!gfx) continue;
          const shape = gfx.querySelector('.djs-visual rect, .djs-visual path, .djs-visual circle, .djs-visual polygon, .djs-visual polyline');
          if (shape) (shape as SVGElement).style.stroke = DEFAULT_STROKE;
        }
      } catch {
        // Validation is best-effort; don't break the editor
      }
    }

    function validateLaneActors(modeler: any) {
      try {
        const names = actorNamesRef.current;
        if (!names.length) return;
        const validSet = new Set(names.map((n) => n.toLowerCase().trim()));
        const elementRegistry = modeler.get('elementRegistry');
        const laneElements = elementRegistry.filter((el: any) => {
          const t = el.businessObject?.$type;
          return t && (t === 'bpmn:Lane' || t === 'bpmn2:Lane');
        });
        for (const el of laneElements) {
          const laneName = (el.businessObject.name || '').trim();
          if (!laneName) continue;
          const isValid = validSet.has(laneName.toLowerCase());
          const gfx = elementRegistry.getGraphics(el);
          if (gfx) {
            // Color the lane label text orange if not a known actor
            const label = gfx.querySelector('.djs-label') || gfx.querySelector('text');
            if (label) {
              const texts = label.tagName === 'text' ? [label] : label.querySelectorAll('text');
              texts.forEach((t: SVGElement) => {
                t.style.fill = isValid ? '' : DARK_ORANGE;
                t.style.fontWeight = isValid ? '' : 'bold';
              });
            }
          }
        }
      } catch {
        // best-effort
      }
    }

    // Fit the diagram to the viewport, then scroll up/right slightly so the
    // canvas-anchored title banner (which sits just above the diagram's
    // content — outside the bounds bpmn-js fits around, since it's an HTML
    // overlay rather than a diagram element) has room to be visible instead
    // of landing just above the visible viewport. Used both on import and
    // whenever the user re-fits via the toolbar, since either can otherwise
    // leave the title scrolled out of view.
    function fitViewportWithTitleRoom(modeler: any) {
      try {
        const canvas = modeler.get('canvas');
        canvas.zoom('fit-viewport');
        const vbox = canvas.viewbox();
        canvas.viewbox({ x: vbox.x - 120, y: vbox.y - 80, width: vbox.outer.width, height: vbox.outer.height });
      } catch { /* canvas not ready */ }
    }

    // Nudge any start event that overlaps its lane's rotated actor-name
    // label rightward, clear of it. Runs on every import (not just freshly
    // generated diagrams) so already-saved diagrams get this fixed on open
    // too. Runs while importingRef.current is still true, so it doesn't
    // mark the diagram dirty just from being opened.
    function shiftStartEventsClearOfLaneLabel(modeler: any) {
      try {
        const elementRegistry = modeler.get('elementRegistry');
        const modeling = modeler.get('modeling');
        const lanes = elementRegistry.filter((el: any) =>
          el.businessObject?.$type === 'bpmn:Lane' && typeof el.x === 'number'
        );
        if (!lanes.length) return;
        const startEvents = elementRegistry.filter((el: any) =>
          el.businessObject?.$type === 'bpmn:StartEvent' && typeof el.x === 'number'
        );
        for (const startEvent of startEvents) {
          const lane = lanes.find((l: any) => startEvent.y >= l.y && startEvent.y <= l.y + l.height);
          if (!lane) continue;
          const clearX = lane.x + START_EVENT_LANE_CLEARANCE;
          if (startEvent.x < clearX) {
            modeling.moveShape(startEvent, { x: clearX - startEvent.x, y: 0 });
          }
        }
      } catch {
        // best-effort
      }
    }

    function hideLegacyDiagramTitleAnnotation(modeler: any) {
      // Older saved diagrams may still carry the diagram-title textAnnotation
      // that used to be baked into the BPMN XML (server/lib/bpmnXmlBuilder.js).
      // The title is now rendered as a canvas-anchored HTML overlay instead
      // (see the diagram title banner in the JSX below), so hide any leftover
      // baked annotation rather than showing both.
      try {
        const elementRegistry = modeler.get('elementRegistry');
        const canvas = modeler.get('canvas');
        const legacyTitleElements = elementRegistry.filter((el: any) =>
          el.businessObject?.$type?.includes('TextAnnotation') && /DiagramTitle/.test(el.id)
        );
        for (const el of legacyTitleElements) {
          const gfx = canvas.getGraphics(el);
          if (gfx) gfx.style.display = 'none';
        }
      } catch {
        // best-effort
      }
    }

    // Diagram title anchor — the point in diagram (canvas) coordinates where
    // the title banner is pinned, positioned just above the top-center of
    // the diagram's content. Recomputed after import and whenever the
    // diagram's content changes so the anchor tracks edits (new/moved/resized
    // elements).
    function computeTitleAnchor() {
      const modeler = modelerRef.current;
      if (!modeler) return;
      try {
        const elementRegistry = modeler.get('elementRegistry');
        const shapes = elementRegistry.getAll().filter((el: any) =>
          el.parent
          && typeof el.x === 'number'
          && typeof el.width === 'number'
          && !el.labelTarget
          && !/DiagramTitle/.test(el.id)
        );
        if (!shapes.length) {
          titleAnchorRef.current = { x: 0, y: 0 };
          return;
        }
        let minX = Infinity;
        let minY = Infinity;
        for (const el of shapes) {
          minX = Math.min(minX, el.x);
          minY = Math.min(minY, el.y);
        }
        // Left-justified: anchor on the diagram's left edge (lane edge) rather
        // than its horizontal center — see the translate(0, -100%) below.
        // Anchored exactly at the first lane's top edge (minY); the fixed
        // TITLE_SCREEN_GAP_PX screen-pixel gap is applied when converting to
        // screen coordinates, so it stays constant regardless of zoom.
        titleAnchorRef.current = { x: minX, y: minY };
      } catch {
        // best-effort
      }
    }

    // Convert the diagram-space title anchor into on-screen pixel
    // coordinates (relative to the canvas container) using the current
    // viewbox, so the title banner tracks panning and zooming exactly like
    // the diagram itself.
    function updateTitleScreenPosition() {
      const modeler = modelerRef.current;
      const anchor = titleAnchorRef.current;
      if (!modeler || !anchor) return;
      try {
        const canvas = modeler.get('canvas');
        const viewbox = canvas.viewbox();
        // The banner scales with the diagram (see titleBannerTransform), so
        // the gap above the first lane scales too.
        setTitleScreenPos({
          left: (anchor.x - viewbox.x) * viewbox.scale,
          top: (anchor.y - viewbox.y) * viewbox.scale - TITLE_SCREEN_GAP_PX * viewbox.scale,
          scale: viewbox.scale,
        });
      } catch {
        // best-effort
      }
    }

    // Composite (stacked) canvas: one anchor per section instead of one for
    // the whole diagram. Sections are told apart by the id prefix
    // composeStackedDiagramXml applies per section ('' for the first,
    // unprefixed section, 'stack_<index>_' for the rest).
    function computeSectionAnchors() {
      const modeler = modelerRef.current;
      const sections = sectionTitlesRef.current;
      if (!modeler || !sections?.length) {
        sectionAnchorsRef.current = [];
        return;
      }
      try {
        const elementRegistry = modeler.get('elementRegistry');
        const allShapes = elementRegistry.getAll().filter((el: any) =>
          el.parent
          && typeof el.x === 'number'
          && typeof el.width === 'number'
          && !el.labelTarget
          // Exclude leftover legacy diagram-title annotations (see
          // hideLegacyDiagramTitleAnnotation) — an older saved section still
          // carrying one would otherwise drag that section's anchor upward,
          // since the annotation gets shifted down with the rest of the
          // section but sits above its real content.
          && !/DiagramTitle/.test(el.id)
        );
        sectionAnchorsRef.current = sections.map((section) => {
          const shapes = allShapes.filter((el: any) => (
            section.prefix ? el.id.startsWith(`${section.prefix}_`) : !/^stack_\d+_/.test(el.id)
          ));
          if (!shapes.length) {
            return { x: 0, y: 0, name: section.name, breadcrumb: section.breadcrumb };
          }
          let minX = Infinity;
          let minY = Infinity;
          for (const el of shapes) {
            minX = Math.min(minX, el.x);
            minY = Math.min(minY, el.y);
          }
          // Left-justified: anchor on the section's left edge (lane edge)
          // rather than its horizontal center. Anchored exactly at the
          // section's first lane top edge — the fixed TITLE_SCREEN_GAP_PX
          // screen-pixel gap is applied in updateSectionScreenPositions.
          return { x: minX, y: minY, name: section.name, breadcrumb: section.breadcrumb };
        });
      } catch {
        // best-effort
      }
    }

    // Screen-space counterpart of updateTitleScreenPosition, for every
    // section anchor at once.
    function updateSectionScreenPositions() {
      const modeler = modelerRef.current;
      if (!modeler || !sectionAnchorsRef.current.length) {
        setSectionScreenPositions((current) => (current.length ? [] : current));
        return;
      }
      try {
        const canvas = modeler.get('canvas');
        const viewbox = canvas.viewbox();
        setSectionScreenPositions(sectionAnchorsRef.current.map((anchor) => ({
          left: (anchor.x - viewbox.x) * viewbox.scale,
          top: (anchor.y - viewbox.y) * viewbox.scale - TITLE_SCREEN_GAP_PX * viewbox.scale,
          scale: viewbox.scale,
          name: anchor.name,
          breadcrumb: anchor.breadcrumb,
        })));
      } catch {
        // best-effort
      }
    }

    // ─── Sticky notes ───────────────────────────────────────────────
    // A note's dx/dy are relative to its own diagram's content anchor (the
    // same anchor computeTitleAnchor/computeSectionAnchors compute for that
    // diagram's title banner) — this helper resolves which anchor that is
    // for a given diagram id, in either single or composite (stacked) mode.
    // sectionTitlesRef and sectionAnchorsRef are always the same length and
    // in the same order (both derived from the sectionTitles prop), so they
    // can be zipped by index.
    function getNoteAnchorForDiagramId(id: string | null): { x: number; y: number } | null {
      if (!id) return null;
      const sections = sectionTitlesRef.current;
      if (sections?.length) {
        const index = sections.findIndex((section) => section.diagramId === id);
        return index >= 0 ? (sectionAnchorsRef.current[index] || null) : null;
      }
      return diagramIdRef.current === id ? titleAnchorRef.current : null;
    }

    // Converts a viewport click point (clientX/clientY) into diagram-space
    // coordinates, for placing a note where the user right-clicked.
    function diagramPointFromClientPoint(clientX: number, clientY: number): { x: number; y: number } | null {
      const modeler = modelerRef.current;
      if (!modeler) return null;
      try {
        const canvas = modeler.get('canvas');
        const viewbox = canvas.viewbox();
        const containerRect = canvas.getContainer().getBoundingClientRect();
        return {
          x: viewbox.x + (clientX - containerRect.left) / viewbox.scale,
          y: viewbox.y + (clientY - containerRect.top) / viewbox.scale,
        };
      } catch {
        return null;
      }
    }

    // Screen-space counterpart of updateTitleScreenPosition/
    // updateSectionScreenPositions, for every currently-loaded note at once.
    // Reads notesByDiagramRef (not the notesByDiagram state var directly) so
    // it can be called from the mount-once effect above without going stale.
    function updateNoteScreenPositions() {
      const modeler = modelerRef.current;
      if (!modeler) return;
      try {
        const canvas = modeler.get('canvas');
        const viewbox = canvas.viewbox();
        const positions: Record<string, { left: number; top: number }> = {};
        Object.entries(notesByDiagramRef.current).forEach(([id, list]) => {
          const anchor = getNoteAnchorForDiagramId(id);
          if (!anchor) return;
          list.forEach((note) => {
            positions[note.id] = {
              left: (anchor.x + note.dx - viewbox.x) * viewbox.scale,
              top: (anchor.y + note.dy - viewbox.y) * viewbox.scale,
            };
          });
        });
        setNoteScreenPositions(positions);
      } catch {
        // best-effort
      }
    }

    async function persistDiagramNotes(id: string, notes: DiagramNote[]) {
      try {
        await saveDiagramNotes(id, notes);
      } catch (err) {
        console.error('[BpmnEditor] Failed to save sticky note(s):', err);
      }
    }

    // Stamps updatedBy/updatedAt and appends one entry to the note's audit
    // trail — the single place every edit (text/color/move) routes through,
    // so "who did what, when" stays consistent no matter which field changed.
    function appendNoteHistory(note: DiagramNote, change: string): DiagramNote {
      const now = new Date().toISOString();
      const userId = currentUserId || 'Unknown';
      const entry: DiagramNoteHistoryEntry = { userId, date: now, change };
      return {
        ...note,
        updatedBy: userId,
        updatedAt: now,
        history: [...(note.history || []), entry],
      };
    }

    // Which diagram a new note (button or right-click) attaches to: the
    // single diagramId, or whichever composite section's title was last
    // clicked (defaulting to the first section until one is).
    function resolveNoteTargetId(): string | null {
      const sections = sectionTitlesRef.current;
      if (sections?.length) {
        const selected = selectedNoteTargetIdRef.current;
        if (selected && sections.some((section) => section.diagramId === selected)) return selected;
        return sections[0]?.diagramId || null;
      }
      return diagramIdRef.current || null;
    }

    function addNoteForDiagram(targetId: string, dx: number, dy: number) {
      const now = new Date().toISOString();
      const userId = currentUserId || 'Unknown';
      const note: DiagramNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        text: '',
        color: STICKY_NOTE_COLORS[0],
        dx,
        dy,
        createdBy: userId,
        createdAt: now,
        updatedBy: userId,
        updatedAt: now,
        history: [{ userId, date: now, change: 'Created the note' }],
      };
      setNotesByDiagram((current) => {
        const list = [...(current[targetId] || []), note];
        void persistDiagramNotes(targetId, list);
        return { ...current, [targetId]: list };
      });
      setNotesCollapsed(false);
    }

    function handleAddNoteButtonClick() {
      const targetId = resolveNoteTargetId();
      if (!targetId) return;
      const count = (notesByDiagramRef.current[targetId] || []).length;
      const cascade = (count % 6) * 24;
      addNoteForDiagram(targetId, 60 + cascade, 60 + cascade);
    }

    function removeNoteContextMenu() {
      if (noteContextMenuRef.current) {
        noteContextMenuRef.current.remove();
        noteContextMenuRef.current = null;
      }
    }

    function showNoteContextMenu(clientX: number, clientY: number) {
      removeNoteContextMenu();
      const targetId = resolveNoteTargetId();
      if (!targetId) return;

      const menu = document.createElement('div');
      menu.style.cssText = `
        position: fixed;
        left: ${clientX}px;
        top: ${clientY}px;
        z-index: 100000;
        min-width: 190px;
        background: #fff;
        border: 1px solid #d9d9d9;
        border-radius: 8px;
        box-shadow: 0 6px 16px rgba(0,0,0,.15);
        padding: 6px;
        font-family: 'IBM Plex Sans', Arial, sans-serif;
        font-size: 12px;
      `;
      const item = document.createElement('div');
      item.textContent = '📌 Add sticky note here';
      item.style.cssText = 'padding:6px 8px;border-radius:6px;cursor:pointer;';
      item.addEventListener('mouseenter', () => { item.style.background = '#f0f5ff'; });
      item.addEventListener('mouseleave', () => { item.style.background = 'transparent'; });
      item.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        removeNoteContextMenu();
        const anchor = getNoteAnchorForDiagramId(targetId);
        const point = diagramPointFromClientPoint(clientX, clientY);
        if (!anchor || !point) return;
        addNoteForDiagram(targetId, point.x - anchor.x, point.y - anchor.y);
      });
      menu.appendChild(item);

      document.body.appendChild(menu);
      noteContextMenuRef.current = menu;

      const closeOnOutside = (ev: MouseEvent) => {
        if (!menu.contains(ev.target as Node)) {
          removeNoteContextMenu();
          document.removeEventListener('mousedown', closeOnOutside, true);
        }
      };
      setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
    }

    const validAppSet = buildExactApplicationIdentifierSet(allApplications);
    const isSelectedAppValid = selectedApp ? validAppSet.has(normalizeApplicationLookupValue(selectedApp.name)) : true;
    const isSelectedTaskValid = selectedTask ? !invalidTaskNamesRef.current.has(selectedTask.name.toLowerCase().trim()) : true;
    const validActorSet = new Set(allActorNames.map((n) => n.toLowerCase().trim()));
    const isSelectedLaneValid = selectedLane ? validActorSet.has(selectedLane.name.toLowerCase().trim()) : true;
    const diagramNameColor = (diagramStatus || '').toLowerCase() === 'invalid' ? '#cc7000' : '#000000';

    // ─── Sticky note interaction handlers (drag / edit / color / delete) ──
    // Plain per-render closures (not inside the mount-once effect) since
    // they're wired to JSX event props below, not bpmn-js's own event bus.
    const handleNoteDragPointerDown = (ownerId: string, note: DiagramNote) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (readOnly) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      noteDragStateRef.current = {
        noteId: note.id,
        ownerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startDx: note.dx,
        startDy: note.dy,
      };
      setDraggingNoteId(note.id);
    };

    const handleNoteDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = noteDragStateRef.current;
      if (!drag) return;
      const modeler = modelerRef.current;
      let scale = 1;
      try {
        scale = modeler ? modeler.get('canvas').viewbox().scale || 1 : 1;
      } catch { /* keep default scale */ }
      const nextDx = drag.startDx + (e.clientX - drag.startClientX) / scale;
      const nextDy = drag.startDy + (e.clientY - drag.startClientY) / scale;
      setNotesByDiagram((current) => {
        const list = (current[drag.ownerId] || []).map((n) => (n.id === drag.noteId ? { ...n, dx: nextDx, dy: nextDy } : n));
        return { ...current, [drag.ownerId]: list };
      });
    };

    const handleNoteDragPointerUp = () => {
      const drag = noteDragStateRef.current;
      noteDragStateRef.current = null;
      setDraggingNoteId(null);
      if (!drag) return;
      const list = notesByDiagramRef.current[drag.ownerId] || [];
      const note = list.find((n) => n.id === drag.noteId);
      if (!note) return;
      // Only log/persist an actual drag — a plain click (pointerdown+up with
      // no real movement) shouldn't add "Moved the note" noise to the history.
      const moved = Math.hypot(note.dx - drag.startDx, note.dy - drag.startDy) > 2;
      if (!moved) return;
      const nextList = list.map((n) => (n.id === drag.noteId ? appendNoteHistory(n, 'Moved the note') : n));
      setNotesByDiagram((current) => ({ ...current, [drag.ownerId]: nextList }));
      void persistDiagramNotes(drag.ownerId, nextList);
    };

    const handleNoteTextChange = (ownerId: string, noteId: string, value: string) => {
      setNotesByDiagram((current) => {
        const list = (current[ownerId] || []).map((n) => (n.id === noteId ? { ...n, text: value } : n));
        return { ...current, [ownerId]: list };
      });
    };

    // Records the note's text as it stood when editing began, so blur can
    // tell whether anything actually changed (see handleNoteTextBlur) —
    // otherwise every focus/blur cycle with no edits would still log a
    // meaningless "Edited the text" history entry.
    const handleNoteTextFocus = (ownerId: string, noteId: string) => {
      const note = (notesByDiagramRef.current[ownerId] || []).find((n) => n.id === noteId);
      noteTextBeforeEditRef.current[noteId] = note?.text || '';
    };

    const handleNoteTextBlur = (ownerId: string, noteId: string) => {
      const list = notesByDiagramRef.current[ownerId] || [];
      const note = list.find((n) => n.id === noteId);
      if (!note) return;
      const before = noteTextBeforeEditRef.current[noteId] ?? '';
      delete noteTextBeforeEditRef.current[noteId];
      if (before === note.text) return; // untouched — nothing to log or save
      const change = before.trim() ? 'Edited the text' : 'Added text';
      const nextList = list.map((n) => (n.id === noteId ? appendNoteHistory(n, change) : n));
      setNotesByDiagram((current) => ({ ...current, [ownerId]: nextList }));
      void persistDiagramNotes(ownerId, nextList);
    };

    const handleNoteColorChange = (ownerId: string, noteId: string, color: string) => {
      const list = notesByDiagramRef.current[ownerId] || [];
      const note = list.find((n) => n.id === noteId);
      if (!note || note.color === color) return;
      const colorName = STICKY_NOTE_COLOR_NAMES[color] || color;
      const nextList = list.map((n) => (n.id === noteId ? appendNoteHistory({ ...n, color }, `Changed color to ${colorName}`) : n));
      setNotesByDiagram((current) => ({ ...current, [ownerId]: nextList }));
      void persistDiagramNotes(ownerId, nextList);
    };

    const handleNoteDelete = (ownerId: string, noteId: string) => {
      setNotesByDiagram((current) => {
        const list = (current[ownerId] || []).filter((n) => n.id !== noteId);
        void persistDiagramNotes(ownerId, list);
        return { ...current, [ownerId]: list };
      });
    };

    // Every note currently on-screen (single diagramId, or every composite
    // section's diagramId), flattened with the diagram each belongs to.
    const visibleNoteOwnerIds = sectionTitles?.length
      ? sectionTitles.map((section) => section.diagramId).filter((id): id is string => Boolean(id))
      : (diagramId ? [diagramId] : []);
    const visibleNotes = visibleNoteOwnerIds.flatMap((ownerId) => (notesByDiagram[ownerId] || []).map((note) => ({ note, ownerId })));
    const canAddNote = !readOnly && Boolean(resolveNoteTargetId());
    // Clears the properties panel when it's open, and the "show properties"
    // collapse-toggle arrow button (top-right, ~28px wide) when it's closed.
    const notesRightOffset = showProperties ? (propsCollapsed ? 44 : propsWidth + 12) : 12;

    // Process Change Radar: small count badge in the corner of a diagram's
    // title banner when Jira has Business Process Flow-linked issues for it
    // (see impactByDiagramId prop) — these have no task to anchor a bpmn-js
    // overlay to, unlike application-linked issues (see renderImpactOverlays).
    function renderDiagramImpactBadge(forDiagramId: string | null | undefined, elementName: string) {
      const issues = forDiagramId ? impactByDiagramId?.[forDiagramId] : undefined;
      if (!issues?.length) return null;
      const hasOverdue = issues.some((issue) => issue.isOverdue);
      return (
        <div
          title={`${issues.length} Jira issue${issues.length === 1 ? '' : 's'} — click for details`}
          onClick={(e) => {
            e.stopPropagation();
            onImpactIndicatorClick?.(issues, { elementType: 'diagram', elementName, diagramId: forDiagramId || undefined });
          }}
          style={{
            position: 'absolute',
            top: -9,
            right: -9,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 18,
            height: 18,
            padding: '0 4px',
            borderRadius: 9,
            background: hasOverdue ? '#ff4d4f' : '#faad14',
            color: '#fff',
            fontSize: 11,
            fontWeight: 700,
            border: '2px solid #fff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.35)',
            cursor: 'pointer',
          }}
        >
          {issues.length}
        </div>
      );
    }

    // SOX: flow-level controls (e.g. the flow's management review control)
    // have no single task to anchor to — badge the diagram's title banner,
    // top-left (the Jira impact badge owns the top-right corner).
    function renderDiagramSoxBadge(forDiagramId: string | null | undefined, elementName: string) {
      if (!soxEnabled || !forDiagramId) return null;
      const sox = soxByDiagram[forDiagramId];
      const controls = sox?.diagramControls || [];
      if (!controls.length) return null;
      const allOnDiagram = [...new Map([
        ...controls,
        ...Object.values(sox.byTaskName).flat(),
        ...Object.values(sox.byApplicationName).flat(),
      ].map((c) => [c.controlId, c] as const)).values()];
      const totalOnDiagram = allOnDiagram.length;
      // Open deviations anywhere on the diagram — the title badge is the
      // flow-wide summary, so clicking it lists the flow-level controls plus
      // every control on the diagram that has a deviation to address.
      const withDeviations = allOnDiagram.filter((c) => soxOpenDeviations([c]).length > 0);
      const openDeviations = soxOpenDeviations(allOnDiagram);
      const worstDeviation = soxWorstSeverity(openDeviations);
      const hasHigh = controls.some((c) => c.auditRisk === 'High');
      return (
        <div
          title={`${soxSummaryTitle(controls)}\n\n${totalOnDiagram} SOX controls attached across this flow's tasks and applications${openDeviations.length ? `\n⚠ ${openDeviations.length} open deviation(s) on ${withDeviations.length} control(s) — click to review` : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            const listed = [...new Map([...controls, ...withDeviations].map((c) => [c.controlId, c] as const)).values()];
            openSoxPanel(elementName, `Business flow · ${totalOnDiagram} controls on this diagram${openDeviations.length ? ` · ${withDeviations.length} with open deviations` : ''}`, listed);
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            height: 22,
            padding: '0 7px 0 5px',
            borderRadius: 11,
            background: SOX_COLOR,
            color: '#fff',
            fontSize: 11,
            fontWeight: 700,
            border: `2px solid ${hasHigh ? '#ff4d4f' : '#fff'}`,
            boxShadow: '0 1px 3px rgba(0,0,0,0.35)',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: SOX_SHIELD_SVG(12, '#fff') }} />
          SOX {totalOnDiagram}
          {worstDeviation && (
            <span
              style={{ marginLeft: 3, padding: '0 5px', height: 16, borderRadius: 8, display: 'inline-flex', alignItems: 'center', background: SOX_DEVIATION_DOT[worstDeviation], color: worstDeviation === 'Low' ? '#614700' : '#fff', fontSize: 10, fontWeight: 800, boxShadow: '0 0 0 1.5px #fff' }}
            >
              ⚠ {openDeviations.length}
            </span>
          )}
        </div>
      );
    }

    // Vendor support for the whole flow: a chip on its own line under the
    // title and breadcrumb, inside the banner (so it scales with it).
    function renderDiagramSupportBadge(forDiagramId: string | null | undefined) {
      if (!supportEnabled || !forDiagramId) return null;
      const data = supportByDiagram[forDiagramId];
      const flow = data?.flow;
      if (!flow || !flow.checkpoints?.length || (!flow.totals.servers && !flow.totals.software)) return null;
      const rating = flow.rating as SupportRating;
      const now = flow.checkpoints[0];
      const y1 = flow.checkpoints[1];
      return (
        <div
          title={`${supportSummaryTitle(flow, 'Vendor support')}${flow.uncataloguedApplications.length ? `\nNot in catalog, not counted: ${flow.uncataloguedApplications.join(', ')}` : ''}${onOpenVendorSupport ? '\n\nClick to open in Vendor Support' : ''}`}
          onClick={(e) => { e.stopPropagation(); onOpenVendorSupport?.(forDiagramId); }}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 4, height: 20, marginTop: 6,
            padding: '0 8px 0 6px', borderRadius: 10, background: SUPPORT_BG[rating], color: SUPPORT_COLOR[rating], fontSize: 11, fontWeight: 700,
            border: `1px solid ${SUPPORT_BORDER[rating]}`, cursor: onOpenVendorSupport ? 'pointer' : 'default', whiteSpace: 'nowrap',
          }}
        >
          <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: SUPPORT_ICON_SVG(12, SUPPORT_COLOR[rating]) }} />
          <span>{pctText(now.serversPct)} srv now · {pctText(y1?.serversPct)} / {pctText(y1?.softwarePct)} sw in 1y</span>
        </div>
      );
    }

    // Top-left corner of a title banner: SOX (the Jira impact badge owns the
    // top-right corner; vendor support sits under the title, in the banner).
    function renderDiagramCornerBadges(forDiagramId: string | null | undefined, elementName: string) {
      const sox = renderDiagramSoxBadge(forDiagramId, elementName);
      if (!sox) return null;
      return (
        <div style={{ position: 'absolute', top: -11, left: -11, display: 'flex', alignItems: 'center', gap: 6, zIndex: 1 }}>
          {sox}
        </div>
      );
    }

    // Related-control chip: expand it if already listed, otherwise add it to
    // the panel — from controls already loaded for this canvas when possible,
    // else fetched by id (e.g. an ITGC for an app on another diagram).
    async function openRelatedSoxControl(controlId: string) {
      if (!soxPanel) return;
      if (soxPanel.controls.some((c) => c.controlId === controlId)) {
        setExpandedSoxControlId(controlId);
        return;
      }
      const loaded = Object.values(soxByDiagram).flatMap((sox) => [
        ...sox.diagramControls,
        ...Object.values(sox.byTaskName).flat(),
        ...Object.values(sox.byApplicationName).flat(),
      ]).find((c) => c.controlId === controlId);
      const control = loaded || await getSoxControl(controlId).catch(() => null);
      if (!control) return;
      setSoxPanel((current) => (current ? { ...current, controls: [...current.controls, control] } : current));
      setExpandedSoxControlId(controlId);
    }

    // One deviation (soxdeviations) inside its control's card: where it was
    // found (audit / source, auditor, date), what it affects, and remediation.
    function renderSoxDeviation(d: SoxDeviation) {
      const sev = SOX_RISK_STYLE[d.severity] || SOX_RISK_STYLE.Medium;
      const fmt = (v?: string) => (v ? dayjs(v).format('MMM D, YYYY') : '—');
      const overdue = Boolean(d.remediation?.targetDate) && d.remediation.status !== 'Closed' && dayjs(d.remediation.targetDate).isBefore(dayjs());
      const row = (label: string, value: ReactNode) => (value ? <tr><td className="text-gray-500 pr-2 align-top whitespace-nowrap py-0.5">{label}</td><td className="py-0.5">{value}</td></tr> : null);
      const a = d.affected || ({} as SoxDeviation['affected']);
      return (
        <div key={d.deviationId} className="rounded-md border p-2" style={{ borderColor: sev.border, background: sev.bg }}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-[11px] font-bold" style={{ color: sev.fg }}>{d.deviationId}</span>
            <span className="px-1.5 rounded text-[10px] font-bold" style={{ background: SOX_DEVIATION_DOT[d.severity], color: d.severity === 'Low' ? '#614700' : '#fff' }}>{d.severity}</span>
            <span className="px-1.5 rounded text-[10px] bg-white border border-gray-200 text-gray-700">{d.category}</span>
            {d.remediation?.repeatFinding && <span className="px-1.5 rounded text-[10px] bg-white border border-red-200 text-red-700">Repeat</span>}
          </div>
          <div className="text-xs font-semibold text-gray-800 mt-1 leading-4">{d.title}</div>
          <div className="text-[10px] text-slate-600 mt-0.5">{d.deficiencyClassification} · {d.deficiencyType}</div>
          <p className="text-xs text-gray-700 leading-5 mt-1.5 mb-0">{d.condition}</p>
          <table className="w-full text-[11px] mt-1.5"><tbody>
            {row('Audit', d.audit?.auditName)}
            {row('Source', `${d.source}${d.audit?.auditorOrganization ? ` — ${d.audit.auditorOrganization}` : ''}`)}
            {row('Auditor', d.audit?.auditor)}
            {row('Date found', `${fmt(d.audit?.auditDate)} (${d.audit?.auditId})`)}
            {row('Period', d.audit?.periodStart ? `${fmt(d.audit.periodStart)} – ${fmt(d.audit.periodEnd)}` : null)}
            {d.testing?.sampleSize ? row('Testing', `${d.testing.exceptions} exception(s) in ${d.testing.sampleSize} sampled · ${d.testing.population}`) : row('Testing', d.testing?.population)}
            {row('Process', a.process)}
            {row('Flow', a.businessFlows?.map((x) => x.name).join(', '))}
            {row('Task', a.tasks?.map((t) => `${t.taskName} (${t.actor})`).join(', '))}
            {row('Application', a.applications?.map((x) => `${x.name}${x.appId ? ` (${x.appId})` : ''}`).join(', '))}
            {row('Database', a.databases?.map((x) => `${x.name}${x.version && !String(x.name).includes(String(x.version)) ? ` ${x.version}` : ''} [${x.softwareId}]`).join(', '))}
            {row('Server', a.servers?.map((x) => `${x.name || x.serverId}${x.patchingStatus ? ` (${x.patchingStatus})` : ''}`).join(', '))}
            {row('API', a.apis?.map((x) => `${x.apiId} ${x.method} ${x.endpoint}`).join(', '))}
          </tbody></table>
          <details className="mt-1.5 text-[11px] text-gray-700">
            <summary className="cursor-pointer text-slate-600">Criteria, cause, effect &amp; recommendation</summary>
            <div className="mt-1 leading-5">
              <div><span className="text-gray-500">Criteria: </span>{d.criteria}</div>
              <div className="mt-1"><span className="text-gray-500">Cause: </span>{d.cause}</div>
              <div className="mt-1"><span className="text-gray-500">Effect: </span>{d.effect}</div>
              <div className="mt-1"><span className="text-gray-500">Recommendation: </span>{d.recommendation}</div>
              <div className="mt-1"><span className="text-gray-500">Management response: </span>{d.managementResponse}</div>
            </div>
          </details>
          <div className="mt-1.5 pt-1.5 border-t text-[11px] flex flex-wrap gap-x-3 gap-y-0.5" style={{ borderColor: sev.border }}>
            <span><span className="text-gray-500">Status: </span><b>{d.remediation?.status}</b></span>
            <span><span className="text-gray-500">Owner: </span>{d.remediation?.owner}</span>
            <span style={{ color: overdue ? '#cf1322' : undefined }}><span className="text-gray-500">Target: </span>{fmt(d.remediation?.targetDate)}{overdue ? ' (overdue)' : ''}</span>
          </div>
        </div>
      );
    }

    function renderSoxControlCard(control: SoxControl) {
      const expanded = expandedSoxControlId === control.controlId;
      const risk = SOX_RISK_STYLE[control.auditRisk] || SOX_RISK_STYLE.Medium;
      const section = (label: string, body: ReactNode) => (
        <div className="mt-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-500 mb-0.5">{label}</div>
          <div className="text-xs text-gray-700 leading-5">{body}</div>
        </div>
      );
      const chips = (items: string[], color = '#475569', bg = '#f1f5f9') => (
        <div className="flex flex-wrap gap-1">
          {items.map((item) => (
            <span key={item} className="px-1.5 py-0.5 rounded text-[10px]" style={{ color, background: bg }}>{item}</span>
          ))}
        </div>
      );
      const scope = control.scope;
      return (
        <div key={control.controlId} id={`sox-card-${control.controlId}`} className="border rounded-lg mb-2 bg-white" style={{ borderColor: expanded ? SOX_BORDER : '#e5e7eb' }}>
          <button
            className="w-full text-left px-3 py-2 hover:bg-purple-50/60 rounded-lg"
            onClick={() => setExpandedSoxControlId(expanded ? null : control.controlId)}
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-xs font-bold" style={{ color: SOX_COLOR }}>{control.controlId}</span>
              <span className="px-1.5 rounded text-[10px] font-semibold border" style={{ color: risk.fg, background: risk.bg, borderColor: risk.border }}>{control.auditRisk} audit risk</span>
              {control.keyControl && <span className="px-1.5 rounded text-[10px] font-semibold border" style={{ color: SOX_COLOR, background: SOX_BG, borderColor: SOX_BORDER }}>Key</span>}
              {(() => {
                const open = soxOpenDeviations([control]);
                const worst = soxWorstSeverity(open);
                if (!worst) return null;
                return <span className="px-1.5 rounded text-[10px] font-bold" style={{ background: SOX_DEVIATION_DOT[worst], color: worst === 'Low' ? '#614700' : '#fff' }}>⚠ {open.length} {worst} deviation{open.length === 1 ? '' : 's'}</span>;
              })()}
              <span className="ml-auto text-gray-400 text-[10px]">{expanded ? '▲' : '▼'}</span>
            </div>
            <div className="text-xs font-semibold text-gray-800 mt-1 leading-4">{control.title}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {[control.category, control.itgcDomain || control.processCycleName, control.controlNature, control.controlType, control.frequency].filter(Boolean).join(' · ')}
            </div>
          </button>
          {expanded && (
            <div className="px-3 pb-3 border-t border-gray-100">
              {(control.deviations?.length || 0) > 0 && section(`Deviations (${control.deviations!.length})`, (
                <div className="flex flex-col gap-2">{control.deviations!.map((d) => renderSoxDeviation(d))}</div>
              ))}
              {section('Control activity', control.description)}
              {section('Control objective', control.controlObjective)}
              {section('Risk addressed (what could go wrong)', control.riskStatement)}
              {control.assertions?.length > 0 && section('Assertions', chips(control.assertions, '#1d39c4', '#f0f5ff'))}
              {control.financialStatementAccounts?.length > 0 && section('Financial statement accounts', chips(control.financialStatementAccounts))}
              {section('Ownership', (
                <table className="w-full"><tbody>
                  <tr><td className="text-gray-500 pr-2 align-top whitespace-nowrap">Control owner</td><td>{control.controlOwner || '—'}</td></tr>
                  <tr><td className="text-gray-500 pr-2 align-top whitespace-nowrap">Performed by</td><td>{control.performedBy || '—'}</td></tr>
                </tbody></table>
              ))}
              {control.observations?.length > 0 && section('Audit observations', (
                <ul className="m-0 pl-4 rounded border p-2 list-disc" style={{ background: '#fffbe6', borderColor: '#ffe58f' }}>
                  {control.observations.map((obs, i) => <li key={i} className="mb-1">{obs}</li>)}
                </ul>
              ))}
              {section('Why auditors target it', control.auditRiskRationale)}
              {section('Evidence', control.evidence)}
              {section('Audit test procedure', control.testingProcedure)}
              {section('Sample size', control.sampleSize)}
              {(scope.applications.length > 0 || scope.tasks.length > 0 || scope.apis.length > 0 || scope.servers.length > 0 || scope.databases.length > 0) && section('Scope', (
                <div className="flex flex-col gap-1.5">
                  {scope.applications.length > 0 && (
                    <div><span className="text-gray-500">Applications: </span>{scope.applications.map((a) => `${a.name}${a.appId ? ` (${a.appId})` : ' (not in catalog)'}`).join(', ')}</div>
                  )}
                  {scope.businessFlows.length > 0 && scope.level !== 'application' && (
                    <div><span className="text-gray-500">Business flow: </span>{scope.businessFlows.map((f) => f.name).join(', ')}</div>
                  )}
                  {scope.tasks.length > 0 && (
                    <div><span className="text-gray-500">Task: </span>{scope.tasks.map((t) => `${t.taskName} (${t.actor})`).join(', ')}</div>
                  )}
                  {scope.apis.length > 0 && (
                    <div>
                      <div className="text-gray-500">APIs ({scope.apis.length}):</div>
                      <div className="max-h-28 overflow-y-auto">
                        {scope.apis.map((api) => (
                          <div key={api.apiId} className="font-mono text-[10px] text-gray-600 truncate" title={api.name}>{api.apiId} {api.method} {api.endpoint}</div>
                        ))}
                      </div>
                    </div>
                  )}
                  {scope.databases.length > 0 && (
                    <div>
                      <div className="text-gray-500">Databases ({scope.databases.length}):</div>
                      <div className="max-h-24 overflow-y-auto">
                        {scope.databases.map((db) => (
                          <div key={db.softwareId} className="text-[10px] text-gray-600">{db.softwareId} · {db.name} {db.version} {db.serverId ? `on ${db.serverId}` : ''}</div>
                        ))}
                      </div>
                    </div>
                  )}
                  {scope.servers.length > 0 && (
                    <div>
                      <div className="text-gray-500">Servers ({scope.servers.length}):</div>
                      <div className="max-h-32 overflow-y-auto">
                        {scope.servers.map((srv) => (
                          <div key={srv.serverId} className="text-[10px] text-gray-600 flex gap-1">
                            <span className="truncate">{srv.name || srv.serverId}</span>
                            <span className="text-gray-400 truncate">{srv.role}</span>
                            <span className="ml-auto whitespace-nowrap" style={{ color: srv.patchingStatus === 'Critical' ? '#cf1322' : srv.patchingStatus === 'Behind' ? '#ad6800' : '#389e0d' }}>{srv.patchingStatus}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {control.relatedControlIds?.length > 0 && section('Related controls', (
                <div className="flex flex-wrap gap-1">
                  {control.relatedControlIds.map((id) => (
                    <button key={id} className="px-1.5 py-0.5 rounded font-mono text-[10px] border hover:bg-purple-100" style={{ color: SOX_COLOR, background: SOX_BG, borderColor: SOX_BORDER }} onClick={() => openRelatedSoxControl(id)}>
                      {id}
                    </button>
                  ))}
                </div>
              ))}
              {control.frameworkRefs?.length > 0 && section('Framework references', chips(control.frameworkRefs))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        className="flex h-full w-full overflow-hidden relative"
        onContextMenu={(e) => {
          if (readOnly) return;
          // Only claim right-clicks on blank canvas background — clicks on
          // an actual bpmn-js element are handled by modeler.on('element.contextmenu')
          // (tasks/lanes) or left to bpmn-js's own default behavior.
          if ((e.target as HTMLElement).closest('.djs-element')) return;
          if (!resolveNoteTargetId()) return;
          e.preventDefault();
          showNoteContextMenu(e.clientX, e.clientY);
        }}
      >
        {!sectionTitles?.length && diagramName && !editingDiagramName && (
          <div
            className="absolute z-20"
            style={{
              left: titleScreenPos ? `${titleScreenPos.left}px` : '0',
              top: titleScreenPos ? `${titleScreenPos.top}px` : '8px',
              ...titleBannerTransform(titleScreenPos?.scale),
              cursor: 'pointer',
            }}
            onClick={() => {
              onCapabilityBack?.();
              setDiagramSelected(true);
              setSelectedTask(null);
              setSelectedLane(null);
              setSelectedApp(null);
              onDiagramNameClick?.();
            }}
            onDoubleClick={() => {
              if (canEditDiagramName && onDiagramNameChange) {
                setEditNameValue(diagramName);
                setEditingDiagramName(true);
              }
            }}
            title={canEditDiagramName ? 'Click for properties, double-click to edit name' : 'Click for properties'}
          >
            <div
              className={`bg-white/90 backdrop-blur-sm border rounded-md px-5 py-2 ${isInFactory ? 'border-gray-200' : 'border-orange-300'}`}
              style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                ...(diagramSelected
                  ? { borderColor: '#1677ff', borderWidth: 2, boxShadow: '0 0 0 3px rgba(22,119,255,0.18)' }
                  : { boxShadow: '0 1px 2px rgba(0,0,0,0.08)' }),
              }}
            >
              <span className="text-xl font-bold" style={{ color: diagramNameColor, textAlign: 'left' }}>{highlightSearchText(diagramName, searchTerm)}</span>
              {diagramBreadcrumb && (
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: 400, letterSpacing: '0.02em', marginTop: 2, textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 480 }}>
                  {highlightSearchText(diagramBreadcrumb, searchTerm)}
                </div>
              )}
              {renderDiagramSupportBadge(diagramId)}
              {renderDiagramImpactBadge(diagramId, diagramName)}
              {renderDiagramCornerBadges(diagramId, diagramName)}
            </div>
          </div>
        )}
        {!sectionTitles?.length && editingDiagramName && (
          <div
            className="absolute z-20"
            style={{
              left: titleScreenPos ? `${titleScreenPos.left}px` : '0',
              top: titleScreenPos ? `${titleScreenPos.top}px` : '8px',
              transform: 'translate(0, -100%)',
            }}
          >
            <div className="bg-white border border-blue-400 rounded-md px-3 py-1.5 shadow-md flex items-center gap-2">
              <input
                className="text-xl font-bold text-gray-700 border-none outline-none bg-transparent min-w-[200px]"
                value={editNameValue}
                onChange={(e) => setEditNameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const trimmed = editNameValue.trim();
                    if (trimmed) onDiagramNameChange?.(trimmed);
                    setEditingDiagramName(false);
                  } else if (e.key === 'Escape') {
                    setEditingDiagramName(false);
                  }
                }}
                onBlur={() => {
                  const trimmed = editNameValue.trim();
                  if (trimmed) onDiagramNameChange?.(trimmed);
                  setEditingDiagramName(false);
                }}
                autoFocus
              />
              <span className="text-xs text-gray-400">Enter to save</span>
            </div>
          </div>
        )}
        {/* Composite (stacked) canvas: one canvas-anchored title banner per
            section — see sectionTitles prop. Clicking a title selects that
            section's diagram as the target for new sticky notes (there's no
            per-section properties drawer in composite mode, unlike the
            single-diagram title above). */}
        {sectionTitles?.length ? sectionScreenPositions.map((pos, index) => {
          const sectionDiagramId = sectionTitles[index]?.diagramId;
          const isNoteTarget = Boolean(sectionDiagramId) && resolveNoteTargetId() === sectionDiagramId;
          return (
            <div
              key={sectionTitles[index]?.prefix || index}
              className="absolute z-20"
              style={{
                left: `${pos.left}px`,
                top: `${pos.top}px`,
                ...titleBannerTransform(pos.scale),
                cursor: sectionDiagramId ? 'pointer' : 'default',
              }}
              onClick={() => { if (sectionDiagramId) setSelectedNoteTargetId(sectionDiagramId); }}
              title={sectionDiagramId ? 'Click to select this diagram (for adding sticky notes)' : undefined}
            >
              <div
                className="bg-white/90 backdrop-blur-sm border rounded-md px-5 py-2"
                style={{
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  borderColor: isNoteTarget ? '#1677ff' : '#e5e7eb',
                  borderWidth: isNoteTarget ? 2 : 1,
                  boxShadow: isNoteTarget ? '0 0 0 3px rgba(22,119,255,0.18)' : '0 1px 2px rgba(0,0,0,0.08)',
                }}
              >
                <span className="text-xl font-bold" style={{ color: '#000000', textAlign: 'left' }}>{highlightSearchText(pos.name, searchTerm)}</span>
                {pos.breadcrumb && (
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: 400, letterSpacing: '0.02em', marginTop: 2, textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 480 }}>
                    {highlightSearchText(pos.breadcrumb, searchTerm)}
                  </div>
                )}
                {renderDiagramSupportBadge(sectionDiagramId)}
                {renderDiagramImpactBadge(sectionDiagramId, pos.name)}
                {renderDiagramCornerBadges(sectionDiagramId, pos.name)}
              </div>
            </div>
          );
        }) : null}
        <div ref={canvasRef} className="bpmn-canvas absolute inset-0" />
        {/* Sticky notes toolbar: "add a note" button, plus a minimize/maximize
            toggle for all notes currently on screen (shown only once at
            least one exists — see visibleNotes below). */}
        {(canAddNote || visibleNotes.length > 0) && (
          <div className="absolute z-30 flex items-center gap-2" style={{ top: 8, right: notesRightOffset }}>
            {canAddNote && (
              <button
                type="button"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-gray-300 text-gray-700 text-xs font-medium shadow-sm hover:bg-amber-50 hover:border-amber-300"
                onClick={handleAddNoteButtonClick}
                title="Add a sticky note to this diagram"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16v12H9l-5 5V4z"/></svg>
                Add Note
              </button>
            )}
            {visibleNotes.length > 0 && (
              <button
                type="button"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-gray-300 text-gray-700 text-xs font-medium shadow-sm hover:bg-gray-50"
                onClick={() => setNotesCollapsed((current) => !current)}
                title={notesCollapsed ? 'Show sticky notes' : 'Minimize sticky notes'}
              >
                {notesCollapsed ? '▢' : '—'} Notes ({visibleNotes.length})
              </button>
            )}
          </div>
        )}
        {visibleNotes.map(({ note, ownerId }) => {
          const pos = noteScreenPositions[note.id];
          if (!pos) return null;
          if (notesCollapsed) {
            return (
              <div
                key={note.id}
                className="absolute z-[25] flex items-center justify-center rounded-full shadow-md cursor-pointer"
                style={{ left: pos.left, top: pos.top, width: 22, height: 22, background: note.color, border: '1px solid rgba(0,0,0,0.25)', fontSize: 11 }}
                title={note.text || 'Sticky note'}
                onClick={() => setNotesCollapsed(false)}
              >
                📌
              </div>
            );
          }
          return (
            <StickyNoteCard
              key={note.id}
              note={note}
              left={pos.left}
              top={pos.top}
              readOnly={readOnly}
              dragging={draggingNoteId === note.id}
              onDragPointerDown={handleNoteDragPointerDown(ownerId, note)}
              onDragPointerMove={handleNoteDragPointerMove}
              onDragPointerUp={handleNoteDragPointerUp}
              onTextChange={(value) => handleNoteTextChange(ownerId, note.id, value)}
              onTextFocus={() => handleNoteTextFocus(ownerId, note.id)}
              onTextBlur={() => handleNoteTextBlur(ownerId, note.id)}
              onColorChange={(color) => handleNoteColorChange(ownerId, note.id, color)}
              onDelete={() => handleNoteDelete(ownerId, note.id)}
            />
          );
        })}
        {/* Collapse toggle when properties hidden */}
        {showProperties && propsCollapsed && (
          <button
            className="absolute right-0 top-2 z-30 bg-white border border-gray-200 rounded-l px-1 py-2 text-gray-500 hover:text-gray-800 hover:bg-gray-50 shadow-sm"
            onClick={() => setPropsCollapsed(false)}
            title="Show properties panel"
          >
            ◀
          </button>
        )}
        {showProperties && (
          <div
            ref={propertiesRef}
            className="properties-panel-container properties-panel-shell border-l border-gray-200 bg-white absolute right-0 top-0 bottom-0 z-10 overflow-hidden"
            style={{
              width: propsCollapsed ? 0 : propsWidth,
              display: (selectedApp || selectedTask?.name || selectedLane || diagramSelected || selectedCapability) ? 'none' : undefined,
              transition: propsResizing.current ? 'none' : 'width 0.2s',
              borderLeftWidth: propsCollapsed ? 0 : undefined,
            }}
          >
            {/* Resize handle */}
            {!propsCollapsed && (
              <div
                style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, cursor: 'col-resize', zIndex: 11 }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  propsResizing.current = true;
                  propsStartX.current = e.clientX;
                  propsStartW.current = propsWidth;
                  const onMove = (ev: MouseEvent) => {
                    const delta = propsStartX.current - ev.clientX;
                    setPropsWidth(Math.max(180, Math.min(500, propsStartW.current + delta)));
                  };
                  const onUp = () => {
                    propsResizing.current = false;
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                  };
                  document.addEventListener('mousemove', onMove);
                  document.addEventListener('mouseup', onUp);
                }}
              />
            )}
          </div>
        )}
        {/* Collapse button — rendered outside propertiesRef so bpmn-js content doesn't cover it */}
        {showProperties && !propsCollapsed && !selectedApp && !selectedTask && !selectedLane && !diagramSelected && !selectedCapability && (
          <button
            className="absolute top-1 bg-white border border-gray-300 rounded shadow-sm text-gray-500 hover:text-gray-800 hover:bg-gray-50 text-xs px-1.5 py-0.5"
            style={{ right: propsWidth + 4, zIndex: 20 }}
            onClick={() => setPropsCollapsed(true)}
            title="Collapse properties panel"
          >
            ▶
          </button>
        )}
        {/* ─── Diagram Properties Panel ─── */}
        {showProperties && !propsCollapsed && diagramSelected && !selectedApp && !selectedTask && !selectedLane && !selectedCapability && (
          <div className="properties-panel-summary-card absolute right-0 top-0 bottom-0 z-20 overflow-y-auto" style={{ width: propsWidth, fontFamily: '"IBM Plex Sans", Arial, sans-serif' }}>
            <div className="p-4">
              <div className="flex items-center gap-2 mb-4">
                <div className={`w-8 h-8 rounded ${isInFactory ? 'bg-blue-50 border border-blue-200' : 'bg-orange-50 border border-orange-200'} flex items-center justify-center`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isInFactory ? '#1677ff' : '#cc7000'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="3"/><path d="M7 7h10"/><path d="M7 12h10"/><path d="M7 17h6"/></svg>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500">Diagram</div>
                  <div className="font-semibold text-sm" style={{ color: diagramNameColor }}>{diagramName || 'Untitled'}</div>
                </div>
              </div>
              <div className="border-t border-gray-100 pt-3">
                <table className="w-full text-xs"><tbody /></table>
              </div>
              {isAlreadyLoaded && (
                <div className="properties-panel-section flex flex-col gap-1.5">
                  <p className="text-xs text-orange-700 mb-1">This diagram already exists in the component view. Choose an action:</p>
                  <button className="properties-panel-btn-primary is-invalid w-full text-xs py-1.5 px-3 text-left flex items-center gap-1.5" onClick={() => onDeleteAndReload?.()} title="Delete the existing component entry and reload from this file">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                    Delete &amp; Reload →
                  </button>
                  <div className="flex gap-1 mt-1">
                    <input className="flex-1 text-xs border border-orange-200 rounded-lg px-2 py-1 focus:outline-none focus:border-orange-400 bg-white" placeholder="New name…" value={newDiagramName} onChange={e => setNewDiagramName(e.target.value)} />
                    <button className="properties-panel-btn-primary is-invalid text-xs py-1 px-2 whitespace-nowrap" onClick={() => { if (newDiagramName.trim()) { onSaveAsNew?.(newDiagramName.trim()); setNewDiagramName(''); } }} disabled={!newDiagramName.trim()} title="Save a renamed copy in draft state">
                      Save as New →
                    </button>
                  </div>
                </div>
              )}
              {!isInFactory && !isAlreadyLoaded && (
                <div className="properties-panel-section flex flex-col gap-1.5">
                  <button className="properties-panel-btn-primary is-invalid w-full text-xs py-1.5 px-3 text-left flex items-center gap-1.5" onClick={() => onAddToFactory?.()} title="Save this diagram to MongoDB">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                    Save to MongoDB →
                  </button>
                </div>
              )}
              {isInFactory && (
                <div className="properties-panel-section flex flex-col gap-1.5">
                  <button className="properties-panel-btn-primary is-valid w-full text-xs py-1.5 px-3 text-left flex items-center gap-1.5" onClick={() => onViewBusinessFlowComponent?.()} title="View in BPMN Component">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 12l2 2 4-4"/></svg>
                    View in BPMN Component →
                  </button>
                </div>
              )}
              <button className="mt-4 w-full text-xs py-1.5 px-3 rounded-lg border border-blue-100 hover:bg-blue-50 text-slate-600" onClick={() => setDiagramSelected(false)}>
                ← Back to Properties
              </button>
            </div>
          </div>
        )}
        {showProperties && !propsCollapsed && selectedTask && !selectedApp && !selectedLane && !diagramSelected && !selectedCapability && (
          <div className="properties-panel-summary-card absolute right-0 top-0 bottom-0 z-20 overflow-y-auto" style={{ width: propsWidth, fontFamily: '"IBM Plex Sans", Arial, sans-serif' }}>
            <div className="p-4">
              <div className="flex items-center gap-2 mb-4">
                <div className={`w-8 h-8 rounded ${isSelectedTaskValid ? 'bg-blue-50 border border-blue-200' : 'bg-orange-50 border border-orange-200'} flex items-center justify-center`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isSelectedTaskValid ? '#1677ff' : '#cc7000'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 12l2 2 4-4"/></svg>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500">Business Task</div>
                  <div className="font-semibold text-sm" style={{ color: isSelectedTaskValid ? '#1677ff' : '#cc7000' }}>{selectedTask.name}</div>
                </div>
              </div>
              <div className="border-t border-gray-100 pt-3">
                <table className="w-full text-xs"><tbody><tr><td className="text-gray-500 py-1 pr-2 align-top">Status</td><td className="py-1"><span className={`px-1.5 py-0.5 rounded text-xs ${isSelectedTaskValid ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-orange-50 text-orange-700 border border-orange-300'}`}>{isSelectedTaskValid ? 'Valid' : 'Invalid'}</span></td></tr><tr><td className="text-gray-500 py-1 pr-2 align-top">Element ID</td><td className="py-1 text-gray-600 break-all">{selectedTask.id}</td></tr></tbody></table>
              </div>
              <div className="border-t border-gray-100 mt-3 pt-3 flex flex-col gap-1.5">
                <button className={`w-full text-xs py-1.5 px-3 rounded border text-left flex items-center gap-1.5 ${isSelectedTaskValid ? 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700' : 'border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-700'}`} onClick={() => onNavigateToFactory?.('tasks', selectedTask.name, isSelectedTaskValid ? 'view' : 'add')} title={isSelectedTaskValid ? 'Open in Business Task Component' : 'Add to Business Task Component'}>
                  {isSelectedTaskValid ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 12l2 2 4-4"/></svg> : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14"/><path d="M5 12h14"/></svg>}
                  {isSelectedTaskValid ? 'View in Task Component →' : 'Add to Task Component →'}
                </button>
              </div>
              <button className="mt-4 w-full text-xs py-1.5 px-3 rounded-lg border border-blue-100 hover:bg-blue-50 text-slate-600" onClick={() => { setSelectedTask(null); onTaskSelect?.(null); }}>
                ← Back to Properties
              </button>
            </div>
          </div>
        )}
        {showProperties && !propsCollapsed && !selectedApp && !selectedTask && selectedLane && !diagramSelected && !selectedCapability && (
          <div className="properties-panel-summary-card absolute right-0 top-0 bottom-0 z-20 overflow-y-auto" style={{ width: propsWidth, fontFamily: '"IBM Plex Sans", Arial, sans-serif' }}>
            <div className="p-4">
              <div className="flex items-center gap-2 mb-4">
                <div className={`w-8 h-8 rounded ${isSelectedLaneValid ? 'bg-blue-50 border border-blue-200' : 'bg-orange-50 border border-orange-200'} flex items-center justify-center`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isSelectedLaneValid ? '#1677ff' : '#cc7000'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/></svg>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500">Actor / Lane</div>
                  <div className="font-semibold text-sm" style={{ color: isSelectedLaneValid ? '#1677ff' : '#cc7000' }}>{selectedLane.name}</div>
                </div>
              </div>
              <div className="border-t border-gray-100 pt-3">
                <table className="w-full text-xs"><tbody><tr><td className="text-gray-500 py-1 pr-2 align-top">Status</td><td className="py-1"><span className={`px-1.5 py-0.5 rounded text-xs ${isSelectedLaneValid ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-orange-50 text-orange-700 border border-orange-300'}`}>{isSelectedLaneValid ? 'Valid' : 'Invalid'}</span></td></tr><tr><td className="text-gray-500 py-1 pr-2 align-top">Element ID</td><td className="py-1 text-gray-600 break-all">{selectedLane.id}</td></tr></tbody></table>
              </div>
              <div className="border-t border-gray-100 mt-3 pt-3 flex flex-col gap-1.5">
                <button className={`w-full text-xs py-1.5 px-3 rounded border text-left flex items-center gap-1.5 ${isSelectedLaneValid ? 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700' : 'border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-700'}`} onClick={() => onNavigateToFactory?.('actors', selectedLane.name, isSelectedLaneValid ? 'view' : 'add')} title={isSelectedLaneValid ? 'Open in Actor Component' : 'Add to Actor Component'}>
                  {isSelectedLaneValid ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/></svg> : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14"/><path d="M5 12h14"/></svg>}
                  {isSelectedLaneValid ? 'View in Actor Component →' : 'Add to Actor Component →'}
                </button>
              </div>
              <button className="mt-4 w-full text-xs py-1.5 px-3 rounded-lg border border-blue-100 hover:bg-blue-50 text-slate-600" onClick={() => setSelectedLane(null)}>
                ← Back to Properties
              </button>
            </div>
          </div>
        )}
        {showProperties && !propsCollapsed && !selectedApp && !selectedTask && !selectedLane && !diagramSelected && selectedCapability && (
          <div className="properties-panel-summary-card absolute right-0 top-0 bottom-0 z-20 overflow-y-auto" style={{ width: propsWidth, fontFamily: '"IBM Plex Sans", Arial, sans-serif' }}>
            <div className="p-4">
              <div className="flex items-center gap-2 mb-4">
                <div className={`w-8 h-8 rounded ${isCapabilityAssigned ? 'bg-blue-50 border border-blue-200' : 'bg-orange-50 border border-orange-200'} flex items-center justify-center`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isCapabilityAssigned ? '#1677ff' : '#cc7000'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z"/></svg>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500">Business Capability</div>
                  <div className="font-semibold text-sm" style={{ color: isCapabilityAssigned ? '#1677ff' : '#cc7000' }}>{selectedCapability.capabilityName}</div>
                </div>
              </div>
              <div className="border-t border-gray-100 pt-3">
                <table className="w-full text-xs"><tbody><tr><td className="text-gray-500 py-1 pr-2 align-top">Status</td><td className="py-1"><span className={`px-1.5 py-0.5 rounded text-xs ${isCapabilityAssigned ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-orange-50 text-orange-700 border border-orange-300'}`}>{isCapabilityAssigned ? 'Assigned' : 'Unassigned'}</span></td></tr><tr><td className="text-gray-500 py-1 pr-2 align-top">Confidence</td><td className="py-1 text-gray-700">{selectedCapability.confidence}%</td></tr><tr><td className="text-gray-500 py-1 pr-2 align-top">ID</td><td className="py-1 text-gray-600">{selectedCapability.capabilityId}</td></tr></tbody></table>
              </div>
              <div className="border-t border-gray-100 mt-3 pt-3 flex flex-col gap-1.5">
                <button className={`properties-panel-btn-primary w-full text-xs py-1.5 px-3 text-left flex items-center gap-1.5 ${isCapabilityAssigned ? 'is-invalid' : 'is-valid'}`} onClick={() => onCapabilityAssignToggle?.(selectedCapability)} title={isCapabilityAssigned ? 'Unassign from diagram' : 'Assign to diagram'}>
                  {isCapabilityAssigned ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg> : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14"/><path d="M5 12h14"/></svg>}
                  {isCapabilityAssigned ? 'Unassign from Diagram →' : 'Assign to Diagram →'}
                </button>
                <button className="properties-panel-btn-primary is-valid w-full text-xs py-1.5 px-3 text-left flex items-center gap-1.5" onClick={() => onCapabilityViewInCatalog?.(selectedCapability)} title="View in Capability Component">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z"/></svg>
                  View in Capability Component →
                </button>
              </div>
              {selectedCapability.justification ? (
                <div className="border-t border-gray-100 mt-3 pt-3">
                  <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">Justification</div>
                  <p className="text-xs text-gray-700 leading-5 m-0">{selectedCapability.justification}</p>
                </div>
              ) : null}
              <button className="mt-4 w-full text-xs py-1.5 px-3 rounded-lg border border-blue-100 hover:bg-blue-50 text-slate-600" onClick={() => onCapabilityBack?.()}>
                ← Back to Properties
              </button>
            </div>
          </div>
        )}
        {selectedApp && !propsCollapsed && (
          <div className="properties-panel-summary-card absolute right-0 top-0 bottom-0 z-20 overflow-y-auto" style={{ width: propsWidth, fontFamily: '"IBM Plex Sans", Arial, sans-serif' }}>
            <div className="p-4">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded bg-blue-50 border border-blue-200 flex items-center justify-center">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isSelectedAppValid ? '#1677ff' : '#cc7000'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500">Application</div>
                  <div className="font-semibold text-sm" style={{ color: isSelectedAppValid ? '#1677ff' : '#cc7000' }}>{getAppDisplayName(selectedApp.name)}</div>
                </div>
              </div>
              {(() => {
                const meta = getAppMeta(selectedApp.name);
                const description = meta?.shortDescription || meta?.businessPurpose || meta?.applPurpose;
                const detailRows = meta ? APPLICATION_DETAIL_FIELDS.filter(({ key }) => String(meta[key] ?? '').trim()) : [];
                const flags = meta ? APPLICATION_FLAG_FIELDS.filter(({ key }) => isYesValue(meta[key])) : [];
                const usedByTasks = selectedApp.usedByTasks?.length ? selectedApp.usedByTasks : [selectedApp.taskName];
                const sox = selectedApp.soxControls || [];
                const openSox = soxOpenDeviations(sox);
                return (
                  <>
                    {meta?.name && meta.name !== getAppDisplayName(selectedApp.name) ? (
                      <div className="text-xs text-slate-600 -mt-2 mb-3">{meta.name}</div>
                    ) : null}
                    {description ? (
                      <p className="text-xs text-gray-700 leading-5 mb-3 mt-0">{description}</p>
                    ) : null}
                    <div className="border-t border-gray-100 pt-3">
                      <table className="w-full text-xs"><tbody>
                        <tr><td className="text-gray-500 py-1 pr-2 align-top">Status</td><td className="py-1"><span className={`px-1.5 py-0.5 rounded text-xs ${isSelectedAppValid ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-orange-50 text-orange-700 border border-orange-300'}`}>{isSelectedAppValid ? 'Valid' : 'Not in application catalog'}</span></td></tr>
                        {detailRows.map(({ key, label }) => (
                          <tr key={key}><td className="text-gray-500 py-1 pr-2 align-top whitespace-nowrap">{label}</td><td className="py-1 text-gray-800 break-words">{String(meta?.[key] ?? '')}</td></tr>
                        ))}
                      </tbody></table>
                    </div>
                    {selectedApp.vendorSupport?.checkpoints && selectedApp.vendorSupport.totals ? (() => {
                      const vs = selectedApp.vendorSupport!;
                      const rating = vs.rating as SupportRating;
                      return (
                        <div className="border-t border-gray-100 mt-3 pt-3">
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="text-xs text-gray-500 uppercase tracking-wide">Vendor support</span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: SUPPORT_BG[rating], color: SUPPORT_COLOR[rating], border: `1px solid ${SUPPORT_BORDER[rating]}` }}>{SUPPORT_LABEL[rating]}</span>
                          </div>
                          <div className="text-xs text-gray-600 mb-1.5">{vs.totals!.servers} servers · {vs.totals!.software} software installs</div>
                          <table className="w-full text-xs"><thead><tr className="text-gray-500"><td className="py-0.5"></td><td className="py-0.5 text-right">Servers</td><td className="py-0.5 text-right">Software</td></tr></thead><tbody>
                            {vs.checkpoints!.map((c) => (
                              <tr key={c.label}>
                                <td className="py-0.5 text-gray-500 whitespace-nowrap">{c.label}</td>
                                <td className="py-0.5 text-right text-gray-800" title={`hardware ${c.hardware} · OS ${c.os}`}>{c.serversAffected} ({pctText(c.serversPct)})</td>
                                <td className="py-0.5 text-right text-gray-800">{c.software} ({pctText(c.softwarePct)})</td>
                              </tr>
                            ))}
                          </tbody></table>
                          {vs.nextLoss ? <div className="text-xs text-gray-700 mt-1.5">Next to lose support: <b>{vs.nextLoss.product} {vs.nextLoss.version}</b> on {vs.nextLoss.date}</div> : null}
                          {vs.drivers?.length ? (
                            <div className="mt-1.5">
                              <div className="text-[11px] text-gray-500 mb-0.5">Losing support within 3 years</div>
                              {vs.drivers.slice(0, 5).map((d) => (
                                <div key={`${d.kind}|${d.product}|${d.version}`} className="text-xs text-gray-700 flex justify-between gap-2">
                                  <span className="truncate">{d.product} {d.version}</span>
                                  <span className="text-gray-500 whitespace-nowrap">{d.installs} · {d.earliest}</span>
                                </div>
                              ))}
                            </div>
                          ) : null}
                          <div className="text-[11px] text-gray-400 mt-1.5">Hardware dates are estimates unless an administrator entered the vendor date.</div>
                        </div>
                      );
                    })() : null}
                    {/* Every other field of the catalog record, grouped. */}
                    <ApplicationRecordDetails
                      key={`${meta?.correlationId || ''}|${selectedApp.name}`}
                      appId={meta?.correlationId || null}
                      appKey={meta?.acronym || selectedApp.name}
                    />
                    {flags.length ? (
                      <div className="border-t border-gray-100 mt-3 pt-3">
                        <div className="text-xs text-gray-500 uppercase tracking-wide mb-1.5">Risk flags</div>
                        <div className="flex flex-wrap gap-1">
                          {flags.map(({ key, label }) => (
                            <span key={key} className="px-1.5 py-0.5 rounded text-[11px] bg-amber-50 text-amber-800 border border-amber-200">{label}</span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <div className="border-t border-gray-100 mt-3 pt-3">
                      <div className="text-xs text-gray-500 uppercase tracking-wide mb-1.5">Used by {usedByTasks.length} task{usedByTasks.length === 1 ? '' : 's'} in this diagram</div>
                      <ul className="m-0 pl-4 text-xs text-gray-800">
                        {usedByTasks.map((taskName) => (
                          <li key={taskName} className={`py-0.5 ${taskName === selectedApp.taskName ? 'font-semibold' : ''}`}>{taskName}</li>
                        ))}
                      </ul>
                    </div>
                    {sox.length ? (
                      <div className="border-t border-gray-100 mt-3 pt-3">
                        <button
                          className="w-full text-xs py-1.5 px-3 rounded border text-left flex items-center gap-1.5"
                          style={{ color: SOX_COLOR, background: SOX_BG, borderColor: SOX_BORDER }}
                          onClick={() => openSoxPanel(getAppDisplayName(selectedApp.name), 'Application · IT general controls', sox)}
                        >
                          <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: SOX_SHIELD_SVG(12, SOX_COLOR) }} />
                          {sox.length} SOX control{sox.length === 1 ? '' : 's'}
                          {openSox.length ? <span className="ml-auto font-semibold" style={{ color: SOX_DEVIATION_DOT[soxWorstSeverity(openSox) || 'Low'] }}>⚠ {openSox.length} open</span> : null}
                        </button>
                      </div>
                    ) : null}
                    {(() => {
                      // Process Change Radar: in-flight Jira work that names this application.
                      const issues = impactByApplicationName?.[normalizeImpactName(selectedApp.name)] || [];
                      if (!issues.length || !onImpactIndicatorClick) return null;
                      const overdue = issues.filter((issue) => issue.isOverdue).length;
                      return (
                        <div className="border-t border-gray-100 mt-3 pt-3">
                          <button
                            className="w-full text-xs py-1.5 px-3 rounded border text-left flex items-center gap-1.5"
                            style={{ color: overdue ? '#a8071a' : '#874d00', background: overdue ? '#fff1f0' : '#fffbe6', borderColor: overdue ? '#ffa39e' : '#ffe58f' }}
                            onClick={() => onImpactIndicatorClick(issues, { elementType: 'task', elementName: getAppDisplayName(selectedApp.name) })}
                          >
                            {issues.length} Jira change{issues.length === 1 ? '' : 's'} in flight
                            {overdue ? <span className="ml-auto font-semibold">{overdue} overdue</span> : null}
                          </button>
                        </div>
                      );
                    })()}
                    {linkedComponentTypes.length ? (
                      <div className="border-t border-gray-100 mt-3 pt-3">
                        <div className="text-xs text-gray-500 uppercase tracking-wide mb-1.5">Linked system components</div>
                        <div className="flex flex-wrap gap-1">
                          {linkedComponentTypes.map((componentType) => (
                            <button
                              key={componentType}
                              className="px-2 py-0.5 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px]"
                              onClick={() => { void loadLinkedRecordsForApp(componentType, selectedApp.name, selectedApp.taskId, meta); }}
                            >
                              {componentType}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                );
              })()}
              <div className="border-t border-gray-100 mt-3 pt-3 flex flex-col gap-1.5">
                <button className="properties-panel-btn-primary is-valid w-full text-xs py-1.5 px-3 text-left flex items-center gap-1.5" onClick={async () => { const exactMatch = getAppMeta(selectedApp.name); if (exactMatch) { onApplicationLinkClick?.(getPreferredApplicationDisplayName(exactMatch, selectedApp.name), exactMatch.correlationId || null); return; } const resolvedApp = await ensureResolvedDiagramApplication(selectedApp.name, selectedApp.taskId); if (resolvedApp) { onApplicationLinkClick?.(getPreferredApplicationDisplayName(resolvedApp, selectedApp.name), resolvedApp.correlationId || null); return; } onNavigateToFactory?.('applications', selectedApp.name, 'add'); }} title={isSelectedAppValid ? 'Open in Application Component' : 'Add to Application Component'}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                  {isSelectedAppValid ? 'View in Application Component →' : 'Add to Application Component →'}
                </button>
              </div>
              <button className="mt-4 w-full text-xs py-1.5 px-3 rounded-lg border border-blue-100 hover:bg-blue-50 text-slate-600" onClick={() => setSelectedApp(null)}>
                {showProperties ? '← Back to Properties' : 'Close'}
              </button>
            </div>
          </div>
        )}

        {/* ─── SOX Control details (right column) ─── Opened from a shield
            icon on a task, application row or title banner; sits above
            whichever properties card is showing and expands/widens the
            column (see openSoxPanel). */}
        {soxPanel && (
          <div
            className="properties-panel-summary-card absolute right-0 top-0 bottom-0 z-40 overflow-y-auto border-l border-gray-200 bg-slate-50"
            style={{ width: Math.max(propsWidth, 400), background: '#f8fafc', fontFamily: '"IBM Plex Sans", Arial, sans-serif', boxShadow: '-4px 0 12px rgba(0,0,0,0.08)' }}
          >
            <div className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 rounded flex items-center justify-center flex-shrink-0" style={{ background: SOX_BG, border: `1px solid ${SOX_BORDER}` }}>
                  <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: SOX_SHIELD_SVG(18, SOX_COLOR) }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs uppercase tracking-wide text-slate-500">SOX Controls</div>
                  <div className="font-semibold text-sm truncate" style={{ color: SOX_COLOR }} title={soxPanel.heading}>{soxPanel.heading}</div>
                  <div className="text-[11px] text-slate-500 truncate" title={soxPanel.subheading}>{soxPanel.subheading}</div>
                </div>
                <button className="text-gray-400 hover:text-gray-700 text-lg leading-none px-1" onClick={() => setSoxPanel(null)} title="Close">×</button>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-3 text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-700">{soxPanel.controls.length} control{soxPanel.controls.length === 1 ? '' : 's'}</span>
                {(['High', 'Medium', 'Low'] as const).map((level) => {
                  const n = soxPanel.controls.filter((c) => c.auditRisk === level).length;
                  if (!n) return null;
                  const style = SOX_RISK_STYLE[level];
                  return <span key={level} className="px-2 py-0.5 rounded-full border" style={{ color: style.fg, background: style.bg, borderColor: style.border }}>{n} {level}</span>;
                })}
                <span className="px-2 py-0.5 rounded-full border" style={{ color: SOX_COLOR, background: SOX_BG, borderColor: SOX_BORDER }}>{soxPanel.controls.filter((c) => c.keyControl).length} key</span>
                {(() => {
                  const open = soxOpenDeviations(soxPanel.controls);
                  const worst = soxWorstSeverity(open);
                  return worst ? <span className="px-2 py-0.5 rounded-full font-semibold" style={{ background: SOX_DEVIATION_DOT[worst], color: worst === 'Low' ? '#614700' : '#fff' }}>⚠ {open.length} open deviation{open.length === 1 ? '' : 's'}</span> : null;
                })()}
              </div>
              {soxPanel.controls.map((control) => renderSoxControlCard(control))}
              <button className="mt-2 w-full text-xs py-1.5 px-3 rounded-lg border border-blue-100 hover:bg-blue-50 text-slate-600 bg-white" onClick={() => setSoxPanel(null)}>
                ← Back to Properties
              </button>
            </div>
          </div>
        )}

        <Modal
          title={`${linkedRecordsModalType}${linkedRecordsModalAppName ? ` - ${linkedRecordsModalAppName}` : ''}`}
          open={linkedRecordsModalOpen}
          onCancel={() => setLinkedRecordsModalOpen(false)}
          footer={null}
          width={1200}
          destroyOnClose
        >
          <div className="grid grid-cols-12 gap-3" style={{ minHeight: 520 }}>
            <div className="col-span-4 border border-gray-200 rounded overflow-hidden">
              <div className="px-3 py-2 text-xs text-gray-500 border-b bg-gray-50">{linkedRecordsModalType} ({linkedRecordsList.length})</div>
              <div style={{ maxHeight: 480, overflowY: 'auto' }}>
                {linkedRecordsLoading ? (
                  <div className="p-4 text-sm text-gray-500">Loading {linkedRecordsModalType.toLowerCase()}...</div>
                ) : !linkedRecordsList.length ? (
                  <div className="p-4 text-sm text-gray-500">No {linkedRecordsModalType.toLowerCase()} associated with this application.</div>
                ) : (
                  linkedRecordsList.map((record) => (
                    <button
                      key={record.id}
                      className={`w-full text-left px-3 py-2 border-b border-gray-100 hover:bg-blue-50 ${selectedLinkedRecordId === record.id ? 'bg-blue-50' : ''}`}
                      onClick={() => setSelectedLinkedRecordId(record.id)}
                    >
                      <div className="text-sm font-medium text-gray-800">{record.name}</div>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="col-span-8 border border-gray-200 rounded overflow-hidden">
              <div className="px-3 py-2 text-xs text-gray-500 border-b bg-gray-50">Properties</div>
              <div className="p-3" style={{ maxHeight: 480, overflowY: 'auto' }}>
                {(() => {
                  const selectedRecord = linkedRecordsList.find((record) => record.id === selectedLinkedRecordId) || null;
                  if (!selectedRecord) {
                    return <div className="text-sm text-gray-500">Select a record to view properties.</div>;
                  }
                  return (
                    <>
                      <div className="text-base font-semibold text-gray-800 mb-3">{selectedRecord.name}</div>
                      <table className="w-full text-xs border border-gray-200">
                        <tbody>
                          {Object.entries(selectedRecord.values)
                            .filter(([, value]) => !(typeof value === 'string' && isKeyLikeString(value)))
                            .sort(([a], [b]) => a.localeCompare(b))
                            .map(([key, value]) => (
                              <tr key={key} className="border-t border-gray-200">
                                <td className="w-1/3 px-2 py-1 text-gray-500 align-top">{toLabel(key)}</td>
                                <td className="px-2 py-1 text-gray-700 align-top">{renderFieldValue(value)}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </Modal>
      </div>
    );
  },
);

BpmnEditor.displayName = 'BpmnEditor';
export default BpmnEditor;

interface StickyNoteCardProps {
  note: DiagramNote;
  left: number;
  top: number;
  readOnly?: boolean;
  dragging: boolean;
  onDragPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDragPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDragPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onTextChange: (value: string) => void;
  onTextFocus: () => void;
  onTextBlur: () => void;
  onColorChange: (color: string) => void;
  onDelete: () => void;
}

/** A draggable, editable Post-it-style note pinned onto the BPMN canvas — see
 * the "Sticky notes" section of BpmnEditor above for how position/persistence
 * work. Kept as its own component purely to keep BpmnEditor's render method
 * readable; all state lives in the parent, except whether the history log
 * below is expanded (purely local display state, nothing to persist). */
function StickyNoteCard({ note, left, top, readOnly, dragging, onDragPointerDown, onDragPointerMove, onDragPointerUp, onTextChange, onTextFocus, onTextBlur, onColorChange, onDelete }: StickyNoteCardProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = note.history || [];
  // Whether anything has happened since creation — the creation entry itself
  // doesn't count as an "edit" for the footer's second line.
  const hasEdits = history.length > 1 || (note.updatedBy && note.updatedAt !== note.createdAt);

  return (
    <div
      className="absolute z-[25] rounded-sm flex flex-col"
      style={{
        left,
        top,
        width: 210,
        background: note.color,
        border: '1px solid rgba(0,0,0,0.15)',
        boxShadow: dragging ? '0 10px 24px rgba(0,0,0,0.28)' : '0 2px 8px rgba(0,0,0,0.18)',
        touchAction: 'none',
      }}
    >
      <div
        className="flex items-center justify-between px-1.5 py-1"
        style={{ cursor: readOnly ? 'default' : 'grab', borderBottom: '1px solid rgba(0,0,0,0.08)' }}
        onPointerDown={onDragPointerDown}
        onPointerMove={onDragPointerMove}
        onPointerUp={onDragPointerUp}
        onPointerCancel={onDragPointerUp}
      >
        <div className="flex items-center gap-1">
          {STICKY_NOTE_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              disabled={readOnly}
              onClick={() => onColorChange(color)}
              onPointerDown={(e) => e.stopPropagation()}
              title="Note color"
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: color,
                border: color === note.color ? '2px solid #333' : '1px solid rgba(0,0,0,0.25)',
                cursor: readOnly ? 'default' : 'pointer',
                padding: 0,
              }}
            />
          ))}
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={onDelete}
            onPointerDown={(e) => e.stopPropagation()}
            title="Delete note"
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'rgba(0,0,0,0.45)', fontSize: 14, lineHeight: 1, padding: '0 2px' }}
          >
            ×
          </button>
        )}
      </div>
      <textarea
        value={note.text}
        readOnly={readOnly}
        placeholder="Type a note…"
        onChange={(e) => onTextChange(e.target.value)}
        onFocus={onTextFocus}
        onBlur={onTextBlur}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          minHeight: 72,
          resize: 'vertical',
          border: 'none',
          background: 'transparent',
          padding: '6px 8px',
          font: '12px/1.4 "IBM Plex Sans", Arial, sans-serif',
          color: '#3a3a2c',
          outline: 'none',
          boxSizing: 'border-box',
        }}
      />
      {/* Who/when footer — creator always shown; a second line appears once
          the note has been edited by anyone. Crisp on purpose: two short
          lines, no wrapping, full detail one click away via History. */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          borderTop: '1px solid rgba(0,0,0,0.1)',
          padding: '4px 8px 5px',
          font: '10px/1.4 "IBM Plex Sans", Arial, sans-serif',
          color: 'rgba(0,0,0,0.55)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`Created by ${note.createdBy || 'Unknown'} on ${formatNoteTimestamp(note.createdAt)}`}>
            👤 {note.createdBy || 'Unknown'} · {formatNoteTimestamp(note.createdAt)}
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              title={historyOpen ? 'Hide history' : 'Show full history'}
              style={{
                flex: '0 0 auto',
                border: 'none',
                background: 'rgba(0,0,0,0.06)',
                borderRadius: 3,
                cursor: 'pointer',
                color: 'inherit',
                font: 'inherit',
                padding: '1px 5px',
              }}
            >
              🕘 {history.length} {historyOpen ? '▲' : '▼'}
            </button>
          )}
        </div>
        {hasEdits && (
          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 1 }} title={`Last edited by ${note.updatedBy || 'Unknown'} on ${formatNoteTimestamp(note.updatedAt)}`}>
            ✎ {note.updatedBy || 'Unknown'} · {formatNoteTimestamp(note.updatedAt)}
          </div>
        )}
        {historyOpen && (
          <div
            style={{
              marginTop: 4,
              maxHeight: 110,
              overflowY: 'auto',
              background: 'rgba(255,255,255,0.55)',
              borderRadius: 4,
              padding: '4px 6px',
            }}
          >
            {[...history].reverse().map((entry, index) => (
              <div key={`${entry.date}_${index}`} style={{ padding: '2px 0', borderTop: index === 0 ? undefined : '1px solid rgba(0,0,0,0.08)' }}>
                <div style={{ fontWeight: 600, color: 'rgba(0,0,0,0.7)' }}>{entry.change}</div>
                <div>{entry.userId} · {formatNoteTimestamp(entry.date)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
