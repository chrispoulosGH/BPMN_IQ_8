import { useEffect, useMemo, useRef, useState } from 'react';
import { App as AntApp, Alert, AutoComplete, Button, Empty, Input, Popconfirm, Spin, Select, Switch, Tag, Tooltip, Typography } from 'antd';
import { ClearOutlined, CloseOutlined, FolderOpenOutlined, LeftOutlined, PartitionOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import { FlowAttention } from './AttentionChips';
import type { DiagramMeta, FactoryNeighborhoodSummary } from '../types';
import { deleteDiagramWithComponent, getCanonicalTypes, getDashboardValueStreamRelationships, getDiagramsForNeighborhood } from '../api';
import { stateTagColor } from '../stateUtils';
import { LEVEL_LABEL, loadFlowHealth, type FlowHealthIndex } from '../utils/flowHealth';

const { Text } = Typography;

// Attention chips on the tiles: components/AttentionChips.tsx (same ratings as the Dashboard).

// ─── Collapsible columns ───
// Each column (search criteria, result tiles) folds to a thin strip with a
// ">" to reopen it. Remembered per browser; the host sizes itself from
// onColumnsChange so the canvas gets the freed space.
export interface DiagramBrowserColumns { criteria: boolean; results: boolean }
const COLUMNS_KEY = 'bpmniq_diagram_columns';
export const COLLAPSED_STRIP_PX = 34;
function readColumns(): DiagramBrowserColumns {
  try {
    const v = JSON.parse(localStorage.getItem(COLUMNS_KEY) || 'null');
    if (v && typeof v === 'object') return { criteria: v.criteria !== false, results: v.results !== false };
  } catch { /* storage unavailable */ }
  return { criteria: true, results: true };
}
/** Width the browser needs for a given open/closed combination (px), or null = default sizing. */
export function diagramBrowserWidth(cols: DiagramBrowserColumns): number | null {
  if (cols.criteria && cols.results) return null;
  if (cols.criteria) return 260 + COLLAPSED_STRIP_PX;
  if (cols.results) return COLLAPSED_STRIP_PX + 380;
  return COLLAPSED_STRIP_PX * 2;
}

function CollapsedStrip({ label, onExpand }: { label: string; onExpand: () => void }) {
  return (
    <div className="flex h-full min-h-0 shrink-0 flex-col items-center border-r border-slate-300 bg-slate-50 pt-2" style={{ width: COLLAPSED_STRIP_PX }}>
      <Tooltip title={`Expand ${label}`} placement="right">
        <Button size="small" type="text" icon={<RightOutlined />} onClick={onExpand} aria-label={`Expand ${label}`} />
      </Tooltip>
      <button
        type="button"
        onClick={onExpand}
        className="mt-3 cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-slate-600 hover:text-blue-700"
        style={{ writingMode: 'vertical-rl', whiteSpace: 'nowrap' }}
        title={`Expand ${label}`}
      >
        {label}
      </button>
    </div>
  );
}

interface FilterDefinition {
  key: string;
  label: string;
  getValues: (diagram: DiagramMeta) => string[];
}

const HIERARCHY_FILTERS: FilterDefinition[] = [
  {
    key: 'lineOfBusiness',
    label: 'Line of Business',
    getValues: (diagram) => [diagram.lineOfBusiness || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'channel',
    label: 'Channel',
    getValues: (diagram) => [diagram.channel || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'product',
    label: 'Product',
    getValues: (diagram) => [diagram.product || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'domain',
    label: 'Domain',
    getValues: (diagram) => [diagram.domain || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'subdomain',
    label: 'Subdomain',
    getValues: (diagram) => [diagram.subdomain || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
];

const COMPONENT_FILTERS: FilterDefinition[] = [
  {
    key: 'businessCapability',
    label: 'Business Capability',
    getValues: (diagram) => [diagram.businessCapability || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'valueStream',
    label: 'Value Stream',
    getValues: (diagram) => [diagram.valueStream || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'journey',
    label: 'Journey',
    getValues: (diagram) => [diagram.journey || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'businessFlow',
    label: 'Business Process Flow',
    getValues: (diagram) => [diagram.businessFlow || diagram.name || ''].map((value) => String(value || '').trim()).filter(Boolean),
  },
  {
    key: 'task',
    label: 'Task',
    getValues: (diagram) => (diagram.tasks || []).map((task) => String(task.name || '').trim()).filter(Boolean),
  },
  {
    key: 'application',
    label: 'Application',
    getValues: (diagram) => (diagram.tasks || []).flatMap((task) => (task.applications || []).map((application) => String(application.name || '').trim()).filter(Boolean)),
  },
];

const SUPPORTED_COMPONENT_FILTERS = [...COMPONENT_FILTERS, ...HIERARCHY_FILTERS];

// What the type-ahead box searches: every hierarchy level, the flow itself,
// its tasks and their applications (API-level objects are deliberately left out).
const QUICK_SEARCH_FIELDS: FilterDefinition[] = [...HIERARCHY_FILTERS, ...COMPONENT_FILTERS];

const QUICK_SEARCH_SUGGESTIONS_PER_FIELD = 6;

const MODEL_HIERARCHY_FILTER_ORDER = [
  'lineOfBusiness',
  'channel',
  'domain',
  'subdomain',
  'product',
  'valueStream',
  'journey',
  'businessCapability',
  'businessFlow',
  'task',
  'application',
];

function normalizeFacetKey(value: string) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function normalizeFacetValue(value: unknown) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\((s|es)\)/g, '$1')
    .replace(/&/g, ' and ')
    .replace(/\//g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFacetMatchKey(value: unknown) {
  return normalizeFacetValue(value).replace(/\s+/g, '');
}

function normalizeFacetMatchVariants(value: unknown) {
  const normalized = normalizeFacetMatchKey(value);
  if (!normalized) return [];

  const variants = new Set<string>([normalized]);
  if (normalized.endsWith('es') && normalized.length > 2) {
    variants.add(normalized.slice(0, -2));
  }
  if (normalized.endsWith('s') && normalized.length > 1) {
    variants.add(normalized.slice(0, -1));
  }
  return [...variants];
}

interface DiagramBrowserProps {
  frameworks: FactoryNeighborhoodSummary[];
  selectedDiagramIds: string[];
  onToggleDiagram: (id: string, neighborhoodName?: string) => void;
  externalFilterRequest?: {
    frameworks?: string[];
    filters?: Record<string, string[]>;
    nonce: number;
  } | null;
  // Fired whenever the user changes the search criteria (frameworks or any
  // facet filter) here in the panel, so the parent can clear the canvas of
  // whatever was previously open before the new result tiles are shown.
  // Not fired for the initial mount, and not needed for externalFilterRequest-
  // driven searches — those callers already clear the canvas themselves
  // before requesting the new filters.
  onSearchChanged?: () => void;
  // Fired after a tile's delete "x" successfully removes a diagram (and its
  // Business Process Flow component row) — lets the parent clear the canvas
  // if that diagram was open, drop it from any selection, and refresh
  // Model Components data for the affected framework.
  onDiagramDeleted?: (id: string, neighborhoodName?: string) => void;
  // Fired on every keystroke in the type-ahead box, so the parent can
  // highlight the same text on the open diagram.
  onQuickSearchChange?: (term: string) => void;
  /** Which columns are open; called on mount and on every collapse/expand. */
  onColumnsChange?: (columns: DiagramBrowserColumns) => void;
}

export default function DiagramBrowser({ frameworks, selectedDiagramIds, onToggleDiagram, externalFilterRequest = null, onSearchChanged, onDiagramDeleted, onQuickSearchChange, onColumnsChange }: DiagramBrowserProps) {
  const { message } = AntApp.useApp();
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
  const [selectedFrameworks, setSelectedFrameworks] = useState<string[]>([]);
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  // Live type-ahead text. Not part of the onSearchChanged effect below, so
  // typing narrows the tiles without clearing the canvas on every keystroke.
  const [quickSearch, setQuickSearch] = useState('');
  const [diagrams, setDiagrams] = useState<DiagramMeta[]>([]);
  const [health, setHealth] = useState<FlowHealthIndex | null>(null);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [columns, setColumns] = useState<DiagramBrowserColumns>(readColumns);
  const onColumnsChangeRef = useRef(onColumnsChange);
  onColumnsChangeRef.current = onColumnsChange;
  useEffect(() => {
    try { localStorage.setItem(COLUMNS_KEY, JSON.stringify(columns)); } catch { /* storage unavailable */ }
    onColumnsChangeRef.current?.(columns);
  }, [columns]);
  const setColumn = (key: keyof DiagramBrowserColumns, open: boolean) => setColumns((c) => ({ ...c, [key]: open }));
  useEffect(() => {
    let live = true;
    loadFlowHealth().then((h) => { if (live) setHealth(h); }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    onQuickSearchChange?.(quickSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickSearch]);
  const isInitialSearchRef = useRef(true);
  // Set by the externalFilterRequest effect below right before it updates
  // selectedFrameworks/filters itself, so the effect watching those same two
  // state vars can tell "the parent just told us to search for this" apart
  // from "the user just changed a dropdown here" — only the latter should
  // fire onSearchChanged (see the prop's doc comment: externalFilterRequest
  // callers already clear the canvas themselves).
  const suppressNextSearchChangeRef = useRef(false);
  useEffect(() => {
    if (isInitialSearchRef.current) {
      isInitialSearchRef.current = false;
      return;
    }
    if (suppressNextSearchChangeRef.current) {
      suppressNextSearchChangeRef.current = false;
      return;
    }
    onSearchChanged?.();
    // onSearchChanged is intentionally omitted so callers can pass an
    // inline callback without re-firing this effect on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFrameworks, filters]);
  const [frameworkComponentTypes, setFrameworkComponentTypes] = useState<string[]>([]);
  const [supplementalFilterOptions, setSupplementalFilterOptions] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const frameworkOptions = useMemo(
    () => frameworks.map((framework) => ({ label: framework.name, value: framework.name })),
    [frameworks],
  );

  useEffect(() => {
    const availableFrameworks = new Set(frameworks.map((framework) => framework.name));
    setSelectedFrameworks((current) => current.filter((name) => availableFrameworks.has(name)));
  }, [frameworks]);

  useEffect(() => {
    if (!externalFilterRequest) return;

    const availableFrameworks = new Set(frameworks.map((framework) => framework.name));
    const requestedFrameworks = (externalFilterRequest.frameworks || []).filter((name) => availableFrameworks.has(name));

    suppressNextSearchChangeRef.current = true;
    setSelectedFrameworks(requestedFrameworks);
    setFilters(externalFilterRequest.filters || {});
    // Leftover type-ahead text would silently narrow the requested results.
    setQuickSearch('');
  }, [externalFilterRequest, frameworks]);

  const facetDefinitions = useMemo(() => {
    const supportedKeys = new Set(frameworkComponentTypes.map(normalizeFacetKey));
    const byKey = new Map<string, FilterDefinition>();

    [...SUPPORTED_COMPONENT_FILTERS]
      .filter((definition) => {
        if (COMPONENT_FILTERS.includes(definition)) {
          return supportedKeys.has(normalizeFacetKey(definition.label));
        }
        return true;
      })
      .forEach((definition) => {
        byKey.set(definition.key, definition);
      });

    return MODEL_HIERARCHY_FILTER_ORDER
      .map((key) => byKey.get(key))
      .filter((definition): definition is FilterDefinition => Boolean(definition));
  }, [frameworkComponentTypes]);

  useEffect(() => {
    let cancelled = false;
    const loadTypes = async () => {
      try {
        const targetFrameworks = selectedFrameworks.length
          ? selectedFrameworks
          : frameworks.map((framework) => framework.name);
        if (!targetFrameworks.length) {
          if (!cancelled) setFrameworkComponentTypes([]);
          return;
        }

        const responses = await Promise.all(targetFrameworks.map((framework) => getCanonicalTypes(framework).catch(() => [])));
        if (!cancelled) {
          const uniqueTypes = Array.from(new Set(responses.flat().map((type) => String(type || '').trim()).filter(Boolean)));
          setFrameworkComponentTypes(uniqueTypes);
        }
      } catch {
        if (!cancelled) setFrameworkComponentTypes([]);
      }
    };

    void loadTypes();
    return () => { cancelled = true; };
  }, [frameworks, selectedFrameworks]);

  useEffect(() => {
    let cancelled = false;
    const loadSupplementalOptions = async () => {
      try {
        const targetFrameworks = selectedFrameworks.length
          ? selectedFrameworks
          : frameworks.map((framework) => framework.name);
        if (!targetFrameworks.length) {
          if (!cancelled) setSupplementalFilterOptions({});
          return;
        }

        const responses = await Promise.all(
          targetFrameworks.map((framework) => getDashboardValueStreamRelationships(framework).catch(() => null)),
        );

        if (cancelled) return;

        const valueStreamValues = new Set<string>();
        const domainValues = new Set<string>();
        const subdomainValues = new Set<string>();
        const businessCapabilityValues = new Set<string>();

        responses.forEach((response) => {
          if (!response) return;
          (response.valueStreams || []).forEach((valueStream) => {
            if (valueStream.name) valueStreamValues.add(String(valueStream.name).trim());
            if (valueStream.domain) domainValues.add(String(valueStream.domain).trim());
            if (valueStream.subdomain) subdomainValues.add(String(valueStream.subdomain).trim());
          });
          (response.capabilities || []).forEach((capability) => {
            if (capability.name) businessCapabilityValues.add(String(capability.name).trim());
          });
        });

        setSupplementalFilterOptions({
          valueStream: [...valueStreamValues].filter(Boolean).sort((left, right) => left.localeCompare(right)),
          domain: [...domainValues].filter(Boolean).sort((left, right) => left.localeCompare(right)),
          subdomain: [...subdomainValues].filter(Boolean).sort((left, right) => left.localeCompare(right)),
          businessCapability: [...businessCapabilityValues].filter(Boolean).sort((left, right) => left.localeCompare(right)),
        });
      } catch {
        if (!cancelled) setSupplementalFilterOptions({});
      }
    };

    void loadSupplementalOptions();

    return () => { cancelled = true; };
  }, [frameworks, selectedFrameworks]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const targetFrameworks = selectedFrameworks.length
          ? selectedFrameworks
          : frameworks.map((framework) => framework.name);
        const responses = await Promise.all(targetFrameworks.map((framework) => getDiagramsForNeighborhood(framework)));
        if (!cancelled) {
          const byId = new Map<string, DiagramMeta>();
          responses.flat().forEach((diagram) => byId.set(diagram._id, diagram));
          setDiagrams([...byId.values()]);
        }
      } catch (err: any) {
        if (!cancelled) {
          setDiagrams([]);
          setError(err?.response?.data?.error || err?.message || 'Unable to load diagrams.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => { cancelled = true; };
  }, [frameworks, selectedFrameworks]);

  const filterOptions = useMemo(() => {
    const options: Record<string, string[]> = {};
    facetDefinitions.forEach((filter) => {
      const diagramValues = diagrams.flatMap((diagram) => filter.getValues(diagram));
      const mergedValues = Array.from(new Set([
        ...diagramValues,
        ...(supplementalFilterOptions[filter.key] || []),
      ].map((value) => String(value || '').trim()).filter(Boolean)));
      options[filter.key] = mergedValues.sort((left, right) => left.localeCompare(right));
    });
    return options;
  }, [diagrams, facetDefinitions, supplementalFilterOptions]);

  const filteredDiagrams = useMemo(() => {
    const activeFilters = facetDefinitions
      .map((filter) => ({
        filter,
        values: filters[filter.key] || [],
      }))
      .filter(({ values }) => values.length > 0);

    if (!activeFilters.length) return diagrams;

    const matchesFilter = (diagram: DiagramMeta, definition: FilterDefinition, values: string[]) => {
      const selectedValues = new Set(values.flatMap((value) => normalizeFacetMatchVariants(value)));
      return definition.getValues(diagram).some((value) => selectedValues.has(normalizeFacetMatchKey(value)));
    };

    return diagrams.filter((diagram) => activeFilters.every(({ filter, values }) => matchesFilter(diagram, filter, values)));
  }, [diagrams, filters, facetDefinitions]);

  const quickSearchTerm = quickSearch.trim().toLowerCase();

  const searchedDiagrams = useMemo(() => {
    if (!quickSearchTerm) return filteredDiagrams;
    return filteredDiagrams.filter((diagram) => QUICK_SEARCH_FIELDS.some((field) => (
      field.getValues(diagram).some((value) => value.toLowerCase().includes(quickSearchTerm))
    )));
  }, [filteredDiagrams, quickSearchTerm]);

  // "Needs attention" narrows only the tiles shown, like the type-ahead, so
  // it never clears the canvas.
  const shownDiagrams = useMemo(() => {
    if (!attentionOnly || !health) return searchedDiagrams;
    return searchedDiagrams.filter((d) => {
      const o = health.byId.get(d._id)?.overall;
      return o === 'red' || o === 'amber';
    });
  }, [searchedDiagrams, attentionOnly, health]);

  // Suggestions are drawn from the facet-filtered set, grouped by object type.
  const quickSearchOptions = useMemo(() => {
    if (!quickSearchTerm) return [];
    return QUICK_SEARCH_FIELDS.map((field) => {
      const matches = new Map<string, number>();
      filteredDiagrams.forEach((diagram) => {
        new Set(field.getValues(diagram)).forEach((value) => {
          if (value.toLowerCase().includes(quickSearchTerm)) matches.set(value, (matches.get(value) || 0) + 1);
        });
      });
      const values = [...matches.entries()]
        .sort(([left], [right]) => {
          const leftPrefix = left.toLowerCase().startsWith(quickSearchTerm) ? 0 : 1;
          const rightPrefix = right.toLowerCase().startsWith(quickSearchTerm) ? 0 : 1;
          return leftPrefix - rightPrefix || left.localeCompare(right);
        })
        .slice(0, QUICK_SEARCH_SUGGESTIONS_PER_FIELD);
      return {
        label: field.label,
        options: values.map(([value, count]) => ({
          value,
          key: `${field.key}:${value}`,
          label: (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{value}</span>
              <span className="shrink-0 text-xs text-slate-400">{count}</span>
            </div>
          ),
        })),
      };
    }).filter((group) => group.options.length > 0);
  }, [filteredDiagrams, quickSearchTerm]);

  const updateFilter = (key: string, values: string[]) => {
    setFilters((current) => ({ ...current, [key]: values }));
  };

  const hasActiveCriteria = Boolean(quickSearch.trim())
    || selectedFrameworks.length > 0
    || Object.values(filters).some((values) => values && values.length > 0);

  // Resets every criterion at once. Like changing a dropdown by hand, this
  // fires onSearchChanged (via the frameworks/filters effect), so the parent
  // clears the canvas too.
  const clearAllFilters = () => {
    setQuickSearch('');
    setSelectedFrameworks([]);
    setFilters({});
  };

  const handleDeleteDiagram = async (diagram: DiagramMeta) => {
    setDeletingIds((current) => new Set(current).add(diagram._id));
    try {
      const result = await deleteDiagramWithComponent(diagram._id);
      setDiagrams((current) => current.filter((d) => d._id !== diagram._id));
      message.success(result.componentDeleted
        ? `Deleted "${diagram.businessFlow || diagram.name}" and its Business Process Flow component.`
        : `Deleted "${diagram.businessFlow || diagram.name}".`);
      onDiagramDeleted?.(diagram._id, diagram.neighborhoodName || undefined);
    } catch (error: any) {
      message.error(error?.response?.data?.error || error?.message || 'Failed to delete diagram.');
    } finally {
      setDeletingIds((current) => {
        const next = new Set(current);
        next.delete(diagram._id);
        return next;
      });
    }
  };

  return (
    <div className="diagram-search-panel flex h-full min-h-0 flex-row border-r border-slate-300">
      {/* Left column: search criteria. Scrolls on its own so a long facet list
          never pushes the results column down. Collapsible to a strip. */}
      {!columns.criteria ? (
        <CollapsedStrip label={hasActiveCriteria ? 'Diagram Search (filtered)' : 'Diagram Search'} onExpand={() => setColumn('criteria', true)} />
      ) : (
      <div className="w-[260px] shrink-0 min-h-0 overflow-y-auto border-r border-slate-300">
      <div className="diagram-search-card m-3 px-4 py-3">
        <div className="mb-3 flex items-center gap-2">
          <Tooltip title="Collapse Diagram Search">
            <Button size="small" type="text" icon={<LeftOutlined />} className="-ml-2" onClick={() => setColumn('criteria', false)} aria-label="Collapse Diagram Search" />
          </Tooltip>
          <FolderOpenOutlined className="text-blue-700" />
          <Text strong className="whitespace-nowrap font-semibold text-slate-700">Diagram Search</Text>
          <Tooltip title="Clear all filters">
            <Button
              size="small"
              type="link"
              icon={<ClearOutlined />}
              className="ml-auto px-1"
              disabled={!hasActiveCriteria}
              onClick={clearAllFilters}
              aria-label="Clear all filters"
            >
              Clear
            </Button>
          </Tooltip>
        </div>
        <div className="grid gap-2">
          <div>
            <Text className="mb-1 block text-xs font-medium text-slate-600">Search</Text>
            <AutoComplete
              className="w-full"
              value={quickSearch}
              options={quickSearchOptions}
              onChange={(value) => setQuickSearch(String(value ?? ''))}
              onSelect={(value) => setQuickSearch(String(value ?? ''))}
              popupMatchSelectWidth={320}
            >
              <Input
                allowClear
                prefix={<SearchOutlined className="text-slate-400" />}
                placeholder="Flow, task, application, domain…"
              />
            </AutoComplete>
          </div>
          <div>
            <Text className="mb-1 block text-xs font-medium text-slate-600">Frameworks</Text>
            <Select
              mode="multiple"
              allowClear
              className="w-full"
              placeholder="All frameworks"
              options={frameworkOptions}
              value={selectedFrameworks}
              onChange={setSelectedFrameworks}
              maxTagCount="responsive"
            />
          </div>
          {facetDefinitions.map((filter) => (
            <div key={filter.key} className="min-w-0">
              <Text className="mb-1 block text-xs font-medium text-slate-600">{filter.label}</Text>
              <Select
                mode="multiple"
                allowClear
                className="w-full"
                placeholder={`All ${filter.label.toLowerCase()} values`}
                options={(filterOptions[filter.key] || []).map((value) => ({ label: value, value }))}
                value={filters[filter.key] || []}
                onChange={(values) => updateFilter(filter.key, values)}
                maxTagCount="responsive"
              />
            </div>
          ))}
        </div>
      </div>
      </div>

      )}

      {/* Right column: search results. Collapsible to a strip. */}
      {!columns.results ? (
        <CollapsedStrip label={`Process flows (${shownDiagrams.length})`} onExpand={() => setColumn('results', true)} />
      ) : (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <Tooltip title="Collapse the process flow tiles">
            <Button size="small" type="text" icon={<LeftOutlined />} className="-ml-1 shrink-0" onClick={() => setColumn('results', false)} aria-label="Collapse the process flow tiles" />
          </Tooltip>
          <Text className="mr-auto text-xs text-slate-600">
            {attentionOnly
              ? `${shownDiagrams.length} of ${searchedDiagrams.length} business process flows need attention`
              : quickSearchTerm
                ? `${searchedDiagrams.length} of ${filteredDiagrams.length} business process flows`
                : `${filteredDiagrams.length} business process flows`}
          </Text>
          <div className="flex items-center gap-2">
            {loading ? <Spin size="small" /> : null}
            <Tooltip title="Show only flows rated Critical or Needs attention (SOX, Jira, security, defect and vendor support; same rules as the Dashboard scorecards)">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <Switch size="small" checked={attentionOnly} onChange={setAttentionOnly} disabled={!health} />
                Needs attention
              </span>
            </Tooltip>
          </div>
        </div>
        {error ? <Alert type="error" message={error} showIcon /> : null}
        {!loading && !error && searchedDiagrams.length > 0 && !shownDiagrams.length ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="None of these flows needs attention" className="mt-10" />
        ) : null}
        {!loading && !error && !searchedDiagrams.length ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No business process flows match these filters" className="mt-10" />
        ) : null}
        <div className="grid min-h-0 grid-cols-1 content-start gap-2 overflow-y-auto pr-1">
          {shownDiagrams.map((diagram) => {
            const selected = selectedDiagramIds.includes(diagram._id);
            const flowHealth = health?.byId.get(diagram._id);
            const overall = flowHealth?.overall;
            const framework = diagram.neighborhoodName || 'Unassigned framework';
            const hierarchy = [
              diagram.lineOfBusiness,
              diagram.channel,
              diagram.product,
              diagram.domain,
              diagram.subdomain,
              diagram.valueStream,
              diagram.journey,
              diagram.businessCapability,
              diagram.businessFlow || diagram.name,
            ]
              .filter(Boolean)
              .join(' | ');
            const isDeleting = deletingIds.has(diagram._id);
            return (
              // Wrapper is relatively positioned so the delete "x" can sit in
              // the tile's upper-right corner as a sibling, not nested inside
              // the tile <button> — nested interactive elements are invalid
              // HTML and would otherwise fire both click handlers at once.
              <div key={diagram._id} className="relative">
                <button
                  type="button"
                  onClick={() => onToggleDiagram(diagram._id, diagram.neighborhoodName || undefined)}
                  className={`diagram-tile min-h-[118px] w-full min-w-0 p-3 text-left ${selected ? 'diagram-tile-selected' : ''}`}
                >
                  <div className="mb-2 flex min-w-0 items-start gap-2 pr-5">
                    <PartitionOutlined className={selected ? 'mt-0.5 shrink-0 text-blue-700' : 'mt-0.5 shrink-0 text-slate-500'} />
                    <Text strong className="min-w-0 flex-1 break-words font-semibold leading-snug">{diagram.businessFlow || diagram.name}</Text>
                  </div>
                  <div className="mb-2 flex max-w-full flex-wrap items-center gap-1">
                    <Tag className="m-0 max-w-full truncate" color="blue">{framework}</Tag>
                    {diagram.status ? (
                      <Tag className="m-0 max-w-full truncate" color={stateTagColor(diagram.status)}>{diagram.status}</Tag>
                    ) : null}
                    {overall === 'red' || overall === 'amber' ? (
                      <Tag className="m-0" color={overall === 'red' ? 'red' : 'gold'}>{LEVEL_LABEL[overall]}</Tag>
                    ) : null}
                  </div>
                  {hierarchy ? (
                    <Tooltip title={hierarchy} placement="bottom" mouseEnterDelay={0.3}>
                      <div className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs leading-relaxed text-slate-600">
                        {hierarchy}
                      </div>
                    </Tooltip>
                  ) : null}
                  {flowHealth ? <FlowAttention health={flowHealth} /> : null}
                </button>
                <Popconfirm
                  title="Delete this diagram?"
                  description={(
                    <span>
                      This permanently deletes the diagram, its Business Process Flow<br />
                      component, and its entries in any search indexes that reference it.
                    </span>
                  )}
                  okText="Delete"
                  okButtonProps={{ danger: true, loading: isDeleting }}
                  cancelText="Cancel"
                  onConfirm={() => handleDeleteDiagram(diagram)}
                >
                  <button
                    type="button"
                    title="Delete diagram and component"
                    aria-label="Delete diagram and component"
                    disabled={isDeleting}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-transparent text-slate-400 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >
                    <CloseOutlined style={{ fontSize: 11 }} />
                  </button>
                </Popconfirm>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
