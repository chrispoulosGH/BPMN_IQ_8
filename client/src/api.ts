import axios from 'axios';
import type { Diagram, DiagramMeta, DiagramNote, DiagramSoxControls, SoxControl, FlowScorecardsResponse, DiagramCreatePayload, DiagramUpdatePayload, DiagramValidationRequest, DiagramValidationReport, FileSaveResult, CapabilityMatchResult, TaskRecord, TaskCreatePayload, ReferenceData, RefItem, CapabilityItem, ApplicationItem, ActorItem, ServerItem, DatabaseItem, FactoryNeighborhoodSummary, CustomFactory, CustomFactoryRow, ModelCatalog, ModelCatalogRow, CatalogTreeResponse, CatalogTreeChildrenResponse, CatalogTreeSearchResponse, ProcessChangeRadarResponse, ProcessChangeSnapshot, ProcessOptimizationProposal, IntegrationMapResponse, ApiSequenceResponse, DiscoveredProcessesResponse, LiveLineageResponse, VehiclesSoldResponse, UndefinedProcessesResponse, BusinessMetricsResponse, FlowEfficiencyResponse } from './types';
export type { RefItem, CapabilityItem, ActorItem, ServerItem, DatabaseItem, FactoryNeighborhoodSummary, CustomFactory, CustomFactoryRow, ModelCatalog, ModelCatalogRow, CatalogTreeResponse, CatalogTreeChildrenResponse, CatalogTreeSearchResponse };

const api = axios.create({ baseURL: '/api', withCredentials: true });

export { api };

const scopedRequestConfig = (neighborhoodName?: string) => {
  const trimmed = String(neighborhoodName || '').trim();
  if (!trimmed) return undefined;
  return { headers: { 'x-neighborhood-name': trimmed } };
};

const scopedModelRequestConfig = (modelName?: string) => {
  const trimmed = String(modelName || '').trim();
  if (!trimmed) return undefined;
  return { headers: { 'x-model-name': trimmed } };
};

export const setApiNeighborhoodScope = (neighborhoodName?: string | null) => {
  if (neighborhoodName && neighborhoodName.trim()) {
    api.defaults.headers.common['x-neighborhood-name'] = neighborhoodName.trim();
    return;
  }
  delete api.defaults.headers.common['x-neighborhood-name'];
};

// Notify listeners when session expires (401)
let onSessionExpired: (() => void) | null = null;
export const setSessionExpiredHandler = (handler: () => void) => { onSessionExpired = handler; };

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && onSessionExpired) {
      onSessionExpired();
    }
    return Promise.reject(err);
  }
);

// ── Auth ─────────────────────────────────────────────────────
export const checkSession = (): Promise<{ authenticated: boolean; user?: { _id: string; userId: string; displayName: string; role?: string | null; capabilities?: { function: string; permission: string }[] } }> =>
  api.get('/auth/session').then((r) => r.data);

export const logout = (): Promise<void> =>
  api.post('/auth/logout').then(() => {});

// ── Diagrams (MongoDB) ──────────────────────────────────────
export const getDiagrams = (): Promise<DiagramMeta[]> =>
  api.get('/diagrams').then((r) => r.data);

export const getDiagramsForNeighborhood = (neighborhoodName: string): Promise<DiagramMeta[]> =>
  api.get('/diagrams', scopedRequestConfig(neighborhoodName)).then((r) => r.data);

export const getDiagram = (id: string): Promise<Diagram> =>
  api.get(`/diagrams/${id}`).then((r) => r.data);

export const createDiagram = (data: DiagramCreatePayload): Promise<Diagram> =>
  api.post('/diagrams', data).then((r) => r.data);

export const updateDiagram = (id: string, data: DiagramUpdatePayload): Promise<Diagram> =>
  api.put(`/diagrams/${id}`, data).then((r) => r.data);

export const deleteDiagram = (id: string): Promise<{ message: string }> =>
  api.delete(`/diagrams/${id}`).then((r) => r.data);

export const getDiagramNotes = (id: string): Promise<DiagramNote[]> =>
  api.get(`/diagrams/${id}/notes`).then((r) => r.data);

// Always sends the full current set of notes — additions, edits, drags, and
// deletes are all just a new array here (see server/routes/diagrams.js).
export const saveDiagramNotes = (id: string, notes: DiagramNote[]): Promise<DiagramNote[]> =>
  api.put(`/diagrams/${id}/notes`, { notes }).then((r) => r.data);

// SOX controls attached to one diagram's flow, tasks and applications — see
// server/routes/soxControls.js. Not neighborhood-scoped (looked up by id).
export const getDiagramSoxControls = (id: string): Promise<DiagramSoxControls> =>
  api.get(`/sox-controls/for-diagram/${id}`).then((r) => r.data);

export const getSoxControl = (controlId: string): Promise<SoxControl> =>
  api.get(`/sox-controls/${encodeURIComponent(controlId)}`).then((r) => r.data);

// Also deletes the diagram's own Business Process Flow component row (and
// rebuilds the search index) — used by the delete "x" on a diagram tile.
export const deleteDiagramWithComponent = (id: string): Promise<{ message: string; componentDeleted: boolean }> =>
  api.delete(`/diagrams/${id}`, { params: { cascadeComponent: true } }).then((r) => r.data);

export interface BatchImportResult {
  success: { _id: string; name: string; fileName: string; status: string }[];
  failed: { fileName: string; error: string }[];
}

export const batchImportDiagrams = (files: { xml: string; fileName: string }[], createdBy?: string): Promise<BatchImportResult> =>
  api.post('/diagrams/batch', { files, createdBy }).then((r) => r.data);

export const searchDiagrams = (q: string): Promise<DiagramMeta[]> =>
  api.get('/diagrams/search', { params: { q } }).then((r) => r.data);

export const validateDiagramReport = (data: DiagramValidationRequest): Promise<DiagramValidationReport> =>
  api.post('/diagrams/validate', data).then((r) => r.data);

// ── Files (Local FS) ────────────────────────────────────────
export const getFiles = (): Promise<string[]> =>
  api.get('/files').then((r) => r.data);

export const getFileXml = (filename: string): Promise<string> =>
  api.get(`/files/${encodeURIComponent(filename)}`).then((r) => r.data);

export const saveFile = (filename: string, xml: string): Promise<FileSaveResult> =>
  api.post('/files', { filename, xml }).then((r) => r.data);

export const deleteFile = (filename: string): Promise<{ message: string }> =>
  api.delete(`/files/${encodeURIComponent(filename)}`).then((r) => r.data);

// ── Capabilities (LLM matching) ─────────────────────────────
export const matchCapabilities = (xml: string): Promise<CapabilityMatchResult> =>
  api.post('/capabilities/match', { xml }).then((r) => r.data);

// ── Tasks (Task Factory) ────────────────────────────────────
export const getTaskReference = (): Promise<ReferenceData> =>
  api.get('/tasks/reference').then((r) => r.data);

export const getTaskReferenceForNeighborhood = (neighborhoodName?: string): Promise<ReferenceData> =>
  api.get('/tasks/reference', scopedRequestConfig(neighborhoodName)).then((r) => r.data);

export const getApplicationReferenceForNeighborhood = (neighborhoodName?: string): Promise<ApplicationItem[]> =>
  api.get('/tasks/reference/applications', scopedRequestConfig(neighborhoodName)).then((r) => r.data);

export const getTasks = (params?: Record<string, string>): Promise<TaskRecord[]> =>
  api.get('/tasks', { params }).then((r) => r.data);

export const getTask = (id: string): Promise<TaskRecord> =>
  api.get(`/tasks/${id}`).then((r) => r.data);

export const createTask = (data: TaskCreatePayload): Promise<TaskRecord> =>
  api.post('/tasks', data).then((r) => r.data);

export const updateTask = (id: string, data: Partial<TaskCreatePayload>): Promise<TaskRecord> =>
  api.put(`/tasks/${id}`, data).then((r) => r.data);

export const deleteTask = (id: string): Promise<{ success: boolean }> =>
  api.delete(`/tasks/${id}`).then((r) => r.data);

export const validateTasks = (taskNames: string[], businessFlow?: string): Promise<{ valid: string[]; invalid: string[] }> =>
  api.post('/tasks/validate', { taskNames, ...(businessFlow ? { businessFlow } : {}) }).then((r) => r.data);

export const getTaskNames = (businessFlow?: string): Promise<string[]> =>
  api.get('/tasks/names', { params: businessFlow ? { businessFlow } : undefined }).then((r) => r.data);

export const getTaskNamesForNeighborhood = (businessFlow?: string, neighborhoodName?: string): Promise<string[]> => {
  const config = scopedRequestConfig(neighborhoodName) || {};
  return api.get('/tasks/names', {
    ...config,
    params: businessFlow ? { businessFlow } : undefined,
  }).then((r) => r.data);
};

export const getBusinessFlowMap = (): Promise<Record<string, string>> =>
  api.get('/diagrams/business-flow-map').then((r) => r.data);

export interface FlowBreadcrumb { name: string; lineOfBusiness: string | null; channel: string | null; product: string | null; domain: string | null; subdomain: string | null; }
export const getFlowBreadcrumbs = (names: string[]): Promise<FlowBreadcrumb[]> =>
  api.get('/diagrams/flow-breadcrumbs', { params: { names: names.join(',') } }).then((r) => r.data);

export interface ValueStreamRelationshipLink {
  capability: string;
  valueStream: string;
  valueStreamKey: string;
  rollupLabel: string;
  count: number;
  businessFlows?: string[];
  // From the capabilitygroupings collection (L2 group / L1 area). An
  // ungrouped capability is its own group under area "Ungrouped".
  capabilityGroup?: string;
  capabilityArea?: string;
  isGrouped?: boolean;
}

export type FlowMatrixMode = 'valueStream' | 'journey';

export interface ValueStreamRelationshipData {
  totalDiagrams: number;
  diagramCount: number;
  valueStreamCount: number;
  capabilityCount: number;
  linkCount: number;
  valueStreams: Array<{
    key: string;
    name: string;
    count: number;
    rollupLabel: string;
    domain: string;
    subdomain: string;
    domainSequence: number | null;
    subdomainSequence: number | null;
    actors?: string[];
    businessFlows?: string[];
  }>;
  capabilities: Array<{ name: string; count: number }>;
  links: ValueStreamRelationshipLink[];
}

export const getDashboardValueStreamRelationships = (neighborhoodName?: string): Promise<ValueStreamRelationshipData> =>
  api.get('/dashboard/value-stream-relationships', scopedRequestConfig(neighborhoodName)).then((r) => r.data);

export const getDashboardFlowRelationships = (neighborhoodName?: string, mode: FlowMatrixMode = 'valueStream'): Promise<ValueStreamRelationshipData> => {
  const config = scopedRequestConfig(neighborhoodName) || {};
  return api.get('/dashboard/value-stream-relationships', {
    ...config,
    params: { mode },
  }).then((r) => r.data);
};

// ── Reference Data CRUD (for ReferenceFactory) ──────────────
export const getRefItems = (collection: string): Promise<RefItem[]> =>
  api.get(`/tasks/reference/${collection}`).then((r) => r.data);

export const createRefItem = (collection: string, name: string, owner?: string, state?: string): Promise<RefItem> =>
  api.post(`/tasks/reference/${collection}`, { name, owner, state }).then((r) => r.data);

export const createApplication = (data: Partial<import('./types').ApplicationItem> & { name: string }): Promise<import('./types').ApplicationItem> =>
  api.post(`/tasks/reference/applications`, data).then((r) => r.data);

export const updateRefItem = (collection: string, id: string, name: string, owner?: string): Promise<RefItem> =>
  api.put(`/tasks/reference/${collection}/${id}`, { name, owner }).then((r) => r.data);

export const updateApplication = (id: string, data: Partial<import('./types').ApplicationItem>): Promise<import('./types').ApplicationItem> =>
  api.put(`/tasks/reference/applications/${id}`, data).then((r) => r.data);

export const deleteRefItem = (collection: string, id: string): Promise<{ success: boolean }> =>
  api.delete(`/tasks/reference/${collection}/${id}`).then((r) => r.data);

// ── Servers (Server Factory) ────────────────────────────────
export const getServers = (params?: { search?: string; applicationCorrelationId?: string; applicationName?: string }): Promise<ServerItem[]> =>
  api.get('/servers', { params }).then((r) => r.data);

export const getApplicationServers = (correlationId: string): Promise<ServerItem[]> =>
  api.get(`/servers/by-application/${encodeURIComponent(correlationId)}`).then((r) => r.data);

export const getServer = (id: string): Promise<ServerItem> =>
  api.get(`/servers/${encodeURIComponent(id)}`).then((r) => r.data);

export const deleteServer = (id: string): Promise<{ success: boolean }> =>
  api.delete(`/servers/${encodeURIComponent(id)}`).then((r) => r.data);

// ── Databases (DB Factory) ─────────────────────────────────
export const getDatabases = (params?: { search?: string; applicationCorrelationId?: string; applicationName?: string }): Promise<DatabaseItem[]> =>
  api.get('/databases', { params }).then((r) => r.data);

export const getApplicationDatabases = (correlationId: string): Promise<DatabaseItem[]> =>
  api.get(`/databases/by-application/${encodeURIComponent(correlationId)}`).then((r) => r.data);

export const getDatabase = (id: string): Promise<DatabaseItem> =>
  api.get(`/databases/${encodeURIComponent(id)}`).then((r) => r.data);

export const deleteDatabase = (id: string): Promise<{ success: boolean }> =>
  api.delete(`/databases/${encodeURIComponent(id)}`).then((r) => r.data);

// ── System Components — generic FK linkage (data-driven, any type) ────
export interface LinkedSystemComponentRecord {
  id: string;
  name: string;
  values: Record<string, unknown>;
}

// The full Applications catalog record (every column) for one application.
export const getApplicationRecord = (appId?: string | null, key?: string | null): Promise<{ primaryKey: string; values: Record<string, unknown> }> =>
  api.get('/system-components/applications/record', { params: { ...(appId ? { appId } : {}), ...(key ? { key } : {}) } }).then((r) => r.data);

export const getSystemComponentLinkedTypes = (target: string = 'Applications'): Promise<string[]> =>
  api.get('/system-components/linked-types', { params: { target } }).then((r) => r.data.types || []);

export const getSystemComponentRecordsLinkedToApplication = (
  componentType: string,
  correlationId: string,
): Promise<LinkedSystemComponentRecord[]> =>
  api
    .get(`/system-components/${encodeURIComponent(componentType)}/linked-to-application/${encodeURIComponent(correlationId)}`)
    .then((r) => r.data);

// ── Custom Factories / Neighborhoods ──────────────────────
export const getFactoryNeighborhoods = (): Promise<FactoryNeighborhoodSummary[]> =>
  api.get('/custom-factories/neighborhoods').then((r) => r.data);

export const createFactoryNeighborhood = (params: { name: string; file: File }): Promise<FactoryNeighborhoodSummary> => {
  const body = new FormData();
  body.append('name', params.name);
  body.append('neighborhoodName', params.name);
  body.append('file', params.file);
  return api.post('/custom-factories/neighborhoods', body).then((r) => r.data);
};

export const deleteFactoryNeighborhood = (name: string): Promise<{ success: boolean; name: string; deletedFactoryCount: number }> =>
  api.delete(`/custom-factories/neighborhoods/${encodeURIComponent(name)}`).then((r) => r.data);

export const deleteAllNeighborhoodComponents = (name: string): Promise<{
  success: boolean;
  neighborhoodName: string;
  deletedFactoryCount: number;
  deletedBatchCount: number;
  deletedCanonicalCount: number;
  deletedIndexCount: number;
}> =>
  api.delete(`/custom-factories/neighborhoods/${encodeURIComponent(name)}/components`).then((r) => r.data);

export const getModelCatalog = (
  name: string,
  page = 1,
  limit = 50,
  search = '',
  searchColumn = '__all__',
  exact = false,
): Promise<ModelCatalog> =>
  api.get(`/custom-factories/neighborhoods/${encodeURIComponent(name)}/catalog`, {
    params: { page, limit, search, searchColumn, exact },
  }).then((r) => r.data);

export const getModelCatalogTree = (name: string, mode: 'full' | 'lazy' = 'full'): Promise<CatalogTreeResponse> =>
  api.get(`/custom-factories/neighborhoods/${encodeURIComponent(name)}/catalog/tree`, { params: mode === 'lazy' ? { mode } : undefined }).then((r) => r.data);

export const getModelCatalogTreeChildren = (name: string, path: string[]): Promise<CatalogTreeChildrenResponse> =>
  api.get(`/custom-factories/neighborhoods/${encodeURIComponent(name)}/catalog/tree/children`, {
    params: { path: path.join('|') },
  }).then((r) => r.data);

export const searchModelCatalogTree = (name: string, term: string, limit = 500): Promise<CatalogTreeSearchResponse> =>
  api.get(`/custom-factories/neighborhoods/${encodeURIComponent(name)}/catalog/tree/search`, {
    params: { term, limit },
  }).then((r) => r.data);

export const getCustomFactories = (neighborhoodName?: string, modelName?: string): Promise<CustomFactory[]> => {
  // Prefer canonical-backed factories for display. Fallback to legacy endpoint if canonical fails.
  if (neighborhoodName && neighborhoodName.trim()) {
    return getCanonicalFactories(neighborhoodName, true, 100).catch(() => {
      const params = { neighborhoodName };
      const modelConfig = scopedModelRequestConfig(modelName);
      const config = { params, ...(modelConfig || {}) } as any;
      return api.get('/custom-factories', config).then((r) => r.data as CustomFactory[]);
    });
  }
  // No neighborhood specified — fall back to legacy endpoint
  return api.get('/custom-factories').then((r) => r.data as CustomFactory[]);
};

export const getDataFactoryTypes = (neighborhoodName?: string): Promise<Array<{ dataType: string; batchCount: number; updatedAt?: string }>> =>
  api.get('/custom-factories', {
    params: {
      loadDomain: 'data',
      summary: 'types',
      ...(neighborhoodName ? { neighborhoodName } : {}),
    },
  }).then((r) => r.data.types || []);

export const getDataDistributions = (
  dataType: string,
  neighborhoodName?: string,
): Promise<{
  distributions: Array<{ column: string; valueCounts: Array<{ value: string; count: number }> }>;
  recordCount: number;
  computedAt: string | null;
  aggregateColumns?: string[];
  locationSummary?: {
    stateCounts?: Array<{ state: string; count: number }>;
    cityCounts?: Array<{ city: string; count: number }>;
  } | null;
}> =>
  api.get(`/custom-factories/data/${encodeURIComponent(dataType)}/distributions`, {
    params: neighborhoodName ? { neighborhoodName } : {},
  }).then((r) => r.data);

export const getDataFactories = (neighborhoodName?: string, dataType?: string): Promise<CustomFactory[]> =>
  api.get('/custom-factories', {
    params: {
      loadDomain: 'data',
      ...(neighborhoodName ? { neighborhoodName } : {}),
      ...(dataType ? { dataType } : {}),
    },
  }).then((r) => r.data as CustomFactory[]);

// --- Canonical API helpers (new) ---
export const getCanonicalTypes = (neighborhoodName: string, domain: 'component' | 'data' = 'component'): Promise<string[]> =>
  api.get(`/canonical/${encodeURIComponent(neighborhoodName)}/types`, { params: domain === 'data' ? { domain } : undefined }).then((r) => r.data.types || []);

export const getCanonicalMeta = (neighborhoodName: string, componentType: string, domain: 'component' | 'data' = 'component'): Promise<any> =>
  api.get(`/canonical/${encodeURIComponent(neighborhoodName)}/${encodeURIComponent(componentType)}/meta`, { params: domain === 'data' ? { domain } : undefined }).then((r) => r.data);

export const getCanonicalRows = (neighborhoodName: string, componentType: string, page = 1, limit = 100, search?: string, domain: 'component' | 'data' = 'component'): Promise<any> =>
  api.get(`/canonical/${encodeURIComponent(neighborhoodName)}/${encodeURIComponent(componentType)}/rows`, { params: { page, limit, search, ...(domain === 'data' ? { domain } : {}) } }).then((r) => r.data);

// Convenience: return an array of factory-like objects for the neighborhood by sampling meta and first page rows
export const getCanonicalFactories = async (neighborhoodName: string, fetchFirstPage = true, pageLimit = 50, domain: 'component' | 'data' = 'component'): Promise<CustomFactory[]> => {
  const types = await getCanonicalTypes(neighborhoodName, domain);
  const out: CustomFactory[] = [];
  for (const t of types) {
    try {
      const meta = await getCanonicalMeta(neighborhoodName, t, domain);
      const rowsResp = fetchFirstPage ? await getCanonicalRows(neighborhoodName, t, 1, Math.min(100, pageLimit), undefined, domain) : { rows: [] };
      const factory: any = {
        _id: `${neighborhoodName}:${t}`,
        neighborhoodName,
        name: t,
        columns: meta.columns || [],
        rowCount: meta.total || 0,
        rows: (rowsResp.rows || []).map((r: any) => ({ _id: r.primaryKey || r._id, values: r.values || {} })),
        foreignKeyColumns: meta.foreignKeyColumns || [],
        sourceColumnName: '',
        shortDescription: '',
      };
      out.push(factory as CustomFactory);
    } catch (e: any) {
      // ignore individual type errors
      console.warn('getCanonicalFactories error for', t, e && e.message);
    }
  }
  return out;
};

export interface ModelSchemaQualifierField {
  fieldName: string;
  label: string;
  diagramField: string;
}
export interface ModelSchemaLevel {
  componentName: string;
  diagramField: string | null;
  qualifierColumns: ModelSchemaQualifierField[];
}
export interface ModelSchemaResponse {
  hierarchyFields: ModelSchemaLevel[];
  nameField: ModelSchemaLevel | null;
}
// Powers the "New Diagram" dialog: the framework's real hierarchy chain
// (Domain, Subdomain, ...) up to its Business Process Flow level.
export const getModelSchema = (neighborhoodName: string): Promise<ModelSchemaResponse> =>
  api.get('/custom-factories/model-schema', { params: { neighborhoodName } }).then((r) => r.data);

// Cascading dropdown options for one hierarchy level, optionally narrowed to
// the children of an already-selected parent value.
export const getHierarchyOptions = (
  neighborhoodName: string,
  componentType: string,
  parentComponentType?: string,
  parentValue?: string,
): Promise<{ options: string[] }> =>
  api.get('/custom-factories/hierarchy-options', {
    params: { neighborhoodName, componentType, parentComponentType, parentValue },
  }).then((r) => r.data);

export const getComponentHierarchies = (neighborhoodName?: string, componentName: string = 'Application', modelName?: string, compact = false, includeChildless = false): Promise<import('./types').HierarchiesResponse> => {
  const params = { neighborhoodName, componentName, ...(compact ? { compact: true } : {}), ...(includeChildless ? { includeChildless: true } : {}) } as any;
  const modelConfig = scopedModelRequestConfig(modelName) || {};
  return api.get('/custom-factories/hierarchies/tree', { params, ...(modelConfig || {}) }).then((r) => r.data);
};

export const getLeafComponent = (neighborhoodName?: string, modelName?: string): Promise<{ leafComponent: string }> => {
  const params = { neighborhoodName } as any;
  const modelConfig = scopedModelRequestConfig(modelName) || {};
  return api.get('/custom-factories/leaf-component', { params, ...(modelConfig || {}) }).then((r) => r.data);
};

export const getCustomFactory = (id: string): Promise<CustomFactory> =>
  api.get(`/custom-factories/${encodeURIComponent(id)}`).then((r) => r.data);

export const getCustomFactoryForModel = (id: string, modelName?: string): Promise<CustomFactory> => {
  const modelConfig = scopedModelRequestConfig(modelName) || {};
  return api.get(`/custom-factories/${encodeURIComponent(id)}`, modelConfig as any).then((r) => r.data);
};

export const getApplicationByCorrelationId = (correlationId: string, neighborhoodName?: string): Promise<any> =>
  api.get(`/reference/applications/by-correlation/${encodeURIComponent(correlationId)}`, scopedRequestConfig(neighborhoodName)).then((r) => r.data);

export const getApplicationByName = (name: string, neighborhoodName?: string): Promise<any> =>
  api.get(`/reference/applications/by-name/${encodeURIComponent(name)}`, scopedRequestConfig(neighborhoodName)).then((r) => r.data);

export const uploadCustomFactory = (params: { neighborhoodName: string; file: File; componentName?: string; dataType?: string; loadDomain?: 'component' | 'data' }): Promise<{ factories: CustomFactory[] }> => {
  const body = new FormData();
  body.append('neighborhoodName', params.neighborhoodName);
  body.append('file', params.file);
  if (params.loadDomain) {
    body.append('loadDomain', params.loadDomain);
  }
  if (params.dataType) {
    body.append('dataType', params.dataType);
  }
  if (params.componentName) {
    body.append('componentName', params.componentName);
  }
  return api.post('/custom-factories/upload', body).then((r) => r.data);
};

export const createCustomFactoryRow = (factoryId: string, payload: { values: Record<string, unknown>; owner?: string; state?: string }, modelName?: string): Promise<CustomFactory> =>
  api.post(`/custom-factories/${encodeURIComponent(factoryId)}/rows`, payload, scopedModelRequestConfig(modelName) as any).then((r) => r.data);

export const updateCustomFactoryRow = (factoryId: string, rowId: string, payload: { values: Record<string, unknown>; owner?: string; state?: string }, modelName?: string): Promise<CustomFactory> =>
  api.put(`/custom-factories/${encodeURIComponent(factoryId)}/rows/${encodeURIComponent(rowId)}`, payload, scopedModelRequestConfig(modelName) as any).then((r) => r.data);

export const deleteCustomFactoryRow = (factoryId: string, rowId: string, modelName?: string): Promise<CustomFactory> =>
  api.delete(`/custom-factories/${encodeURIComponent(factoryId)}/rows/${encodeURIComponent(rowId)}`, scopedModelRequestConfig(modelName) as any).then((r) => r.data);

export const deleteCustomFactory = (factoryId: string, modelName?: string): Promise<{ success: boolean; factoryId: string; neighborhoodName: string; name: string }> =>
  api.delete(`/custom-factories/${encodeURIComponent(factoryId)}`, scopedModelRequestConfig(modelName) as any).then((r) => r.data);

// Delete a single Data type (e.g. Data[Applications]) without affecting other Data types (e.g. Data[Servers]).
export const deleteDataComponentType = (
  dataType: string,
  neighborhoodName?: string,
): Promise<{
  success: boolean;
  dataType: string;
  deletedBatchCount: number;
  deletedDataCount: number;
  deletedCanonicalDataCount: number;
  deletedDataIndexCount: number;
}> =>
  api
    .delete(`/custom-factories/data/${encodeURIComponent(dataType)}`, {
      params: neighborhoodName && neighborhoodName !== '__all__' ? { neighborhoodName } : undefined,
    })
    .then((r) => r.data);

// ── Capabilities CRUD (for CapabilitiesFactory) ─────────────
export const getCapabilities = (): Promise<CapabilityItem[]> =>
  api.get('/capabilities', { params: { limit: 5000, skip: 0 } }).then((r) => r.data.capabilities || r.data);

export const createCapability = (data: Partial<CapabilityItem>): Promise<CapabilityItem> =>
  api.post('/capabilities', data).then((r) => r.data);

export const updateCapability = (id: string, data: Partial<CapabilityItem>): Promise<CapabilityItem> =>
  api.put(`/capabilities/${id}`, data).then((r) => r.data);

export const deleteCapability = (id: string): Promise<{ success: boolean }> =>
  api.delete(`/capabilities/${id}`).then((r) => r.data);

// ── Actors CRUD (for ActorFactory) ──────────────────────────────
export const getActors = (): Promise<ActorItem[]> =>
  api.get('/actors').then((r) => r.data);

export const getActorsForNeighborhood = (neighborhoodName?: string): Promise<ActorItem[]> =>
  api.get('/actors', scopedRequestConfig(neighborhoodName)).then((r) => r.data);

export const createActor = (data: Partial<ActorItem>): Promise<ActorItem> =>
  api.post('/actors', data).then((r) => r.data);

export const updateActor = (id: string, data: Partial<ActorItem>): Promise<ActorItem> =>
  api.put(`/actors/${id}`, data).then((r) => r.data);

export const deleteActor = (id: string): Promise<{ success: boolean }> =>
  api.delete(`/actors/${id}`).then((r) => r.data);

// ── State Transitions ───────────────────────────────────────
export interface StatusRefTransition {
  role: string;
  action: string;
  from: string;
  to: string;
}

// Backed by the status_ref Mongo collection (server/models/StatusRef.js) —
// replaces the STATE_TRANSITIONS constant that used to be hardcoded in
// BpmnFactory.tsx.
export const getStatusTransitions = (): Promise<StatusRefTransition[]> =>
  api.get('/states/transitions').then((r) => r.data);

export const transitionState = (collection: string, id: string, action: string, role: string): Promise<{ previousState: string; newState: string; record: any }> =>
  api.post('/states/transition', { collection, id, action, role }).then((r) => r.data);

// ── Dashboard ───────────────────────────────────────────────
export const getDashboardTaskRisk = (): Promise<any[]> =>
  api.get('/dashboard/task-risk').then((r) => r.data);

export const getDashboardFlowRisk = (): Promise<any[]> =>
  api.get('/dashboard/flow-risk').then((r) => r.data);

export const getDashboardCapabilityFlowRelationships = (): Promise<{
  totalDiagrams: number;
  diagramsWithCapabilities: number;
  capabilityCount: number;
  businessFlowCount: number;
  linkCount: number;
  capabilities: Array<{ name: string; count: number }>;
  businessFlows: Array<{ name: string; count: number }>;
  links: Array<{ capability: string; businessFlow: string; count: number }>;
}> => api.get('/dashboard/capability-flow-relationships').then((r) => r.data);

export const getDashboardLobDrilldownTree = (path?: string[]): Promise<{
  levels: string[];
  totalDiagrams: number;
  rootCount: number;
  mode?: 'full' | 'lazy';
  tree: Array<{
    id: string;
    name: string;
    level: string;
    count: number;
    metadata?: { correlationId?: string };
    hasChildren?: boolean;
    children: any[];
  }>;
}> => api.get('/dashboard/lob-drilldown-tree', { params: path && path.length ? { path: path.join('|') } : undefined }).then((r) => r.data);

export const getDashboardFlow3D = (): Promise<{ businessFlows: string[]; points: Array<{ appName: string; businessCriticality: string; lifecycleStatus: string; task: string; businessFlow: string; taskOrder: number }>; taskOrders: Record<string, string[]> }> =>
  api.get('/dashboard/flow-3d').then((r) => r.data);

export const getDashboardFlowCost3D = (): Promise<{ businessFlows: string[]; points: Array<{ businessFlow: string; task: string; taskOrder: number; year: number; totalCost: number; opCost: number; devCost: number }>; taskOrders: Record<string, string[]> }> =>
  api.get('/dashboard/flow-cost-3d').then((r) => r.data);

export interface FeatureCostFeature { jiraFeatureKey: string; featureName: string; featureDescription: string; devCost: number; }
export interface FeatureCostPoint { businessFlow: string; task: string; application: string; year: number; quarter: string; cost: number; features: FeatureCostFeature[]; }
export const getDashboardFeatureCost3D = (): Promise<{ businessFlows: string[]; applications: string[]; points: FeatureCostPoint[] }> =>
  api.get('/dashboard/feature-cost-3d').then((r) => r.data);

// Top business flows by estimated security-breach probability — probability
// is the fraction of the flow's actual Servers/Software examined that carry
// a real, externally established issue (CVE, missed patch, expired
// OS/software support, non-compliant posture); severity is a separate
// High/Med/Low rating of how damaging a breach would be, based on the
// flow's Applications' own data/security classification.
export interface BusinessFlowSecurityRisk {
  businessFlow: string;
  probability: number;
  severity: 'High' | 'Med' | 'Low';
  applicationCount: number;
  applicationNames: string[];
  serverCount: number;
  softwareCount: number;
  apiCount: number;
  criticalServerCount: number;
  criticalSoftwareCount: number;
}
export const getDashboardBusinessFlowSecurityRisk = (): Promise<{ flows: BusinessFlowSecurityRisk[] }> =>
  api.get('/dashboard/business-flow-security-risk').then((r) => r.data);

// Per-application breakdown for one business flow, selected from the Top 20
// Security Vulnerability chart — same probability/severity per application,
// plus enough detail (which specific servers/software tripped the "at
// risk" check, and why the application is rated the severity it is) to
// explain the numbers once an application is selected in the 3D view.
export interface BusinessFlowSecurityRiskServer {
  name: string;
  criticalVulns: number;
  highVulns: number;
  patchingStatus: string;
  complianceStatus: string;
  osName: string;
  osEol: boolean;
}
export interface BusinessFlowSecurityRiskSoftware {
  name: string;
  knownSecurityIssues: string;
  endOfSupport: boolean;
}
export interface BusinessFlowSecurityRiskApp {
  appId: string;
  name: string;
  probability: number;
  severity: 'High' | 'Med' | 'Low';
  securityClassification: string;
  dataClassification: string;
  complianceRequirements: string;
  internetFacing: string;
  customerFacing: string;
  serverCount: number;
  softwareCount: number;
  apiCount: number;
  atRiskServerCount: number;
  atRiskSoftwareCount: number;
  atRiskServers: BusinessFlowSecurityRiskServer[];
  atRiskSoftware: BusinessFlowSecurityRiskSoftware[];
}
export const getDashboardBusinessFlowSecurityRiskApps = (flow: string): Promise<{ businessFlow: string; applications: BusinessFlowSecurityRiskApp[] }> =>
  api.get('/dashboard/business-flow-security-risk/apps', { params: { flow } }).then((r) => r.data);

// Top business flows by estimated operational-defect/failure probability —
// same ratio methodology as security risk above, but the "at risk" signals
// are reliability ones (out-of-warranty + stale firmware, CPU/memory
// overutilization, weak backup cadence, lapsed software support) instead of
// security ones; criticality is a separate High/Med/Low rating of how
// business-critical a failure would be, based on the flow's Applications'
// own BUSINESS_CRITICALITY rating.
export interface BusinessFlowDefectRisk {
  businessFlow: string;
  probability: number;
  criticality: 'High' | 'Med' | 'Low';
  applicationCount: number;
  applicationNames: string[];
  serverCount: number;
  softwareCount: number;
  apiCount: number;
  criticalServerCount: number;
  criticalSoftwareCount: number;
}
export const getDashboardBusinessFlowDefectRisk = (): Promise<{ flows: BusinessFlowDefectRisk[] }> =>
  api.get('/dashboard/business-flow-defect-risk').then((r) => r.data);

// Per-application breakdown for one business flow, selected from the Top 20
// Defect Risk chart — same probability/criticality per application, plus
// which specific servers/software tripped the "at risk" check.
export interface BusinessFlowDefectRiskServer {
  name: string;
  cpuUtilPct: number;
  memoryUtilPct: number;
  backupStatus: string;
  warrantyExpired: boolean;
  firmwareStale: boolean;
}
export interface BusinessFlowDefectRiskSoftware {
  name: string;
  endOfSupport: boolean;
}
export interface BusinessFlowDefectRiskApp {
  appId: string;
  name: string;
  probability: number;
  criticality: 'High' | 'Med' | 'Low';
  businessCriticality: string;
  internetFacing: string;
  customerFacing: string;
  serverCount: number;
  softwareCount: number;
  apiCount: number;
  atRiskServerCount: number;
  atRiskSoftwareCount: number;
  atRiskServers: BusinessFlowDefectRiskServer[];
  atRiskSoftware: BusinessFlowDefectRiskSoftware[];
}
export const getDashboardBusinessFlowDefectRiskApps = (flow: string): Promise<{ businessFlow: string; applications: BusinessFlowDefectRiskApp[] }> =>
  api.get('/dashboard/business-flow-defect-risk/apps', { params: { flow } }).then((r) => r.data);

// Per-application inputs to the two risk formulas above (asset counts,
// at-risk counts, severity/criticality rank, internet-facing) for every
// application in the System Components neighborhood — keyed by `acronym`,
// which is exactly what a Diagram's tasks[].applications[].name stores.
// Unlike the business-flow-* routes, this doesn't roll up to any one flow —
// see client/src/utils/quantitativeModel.ts, which aggregates this over an
// arbitrary (including live, unsaved) set of application names for the
// Quantitative Modeling "what-if" screen.
export interface ApplicationRiskProfile {
  appId: string;
  acronym: string;
  name: string;
  assetCount: number;
  atRiskCountSecurity: number;
  atRiskCountDefect: number;
  internetFacing: boolean;
  securitySeverityRank: number;
  defectCriticalityRank: number;
}
export const getApplicationRiskReference = (): Promise<{ applications: ApplicationRiskProfile[] }> =>
  api.get('/dashboard/application-risk').then((r) => r.data);

export interface CostByYearItem { name: string; opCost: number; devCost: number; totalCost: number; }
export interface TaskCostByYearItem extends CostByYearItem { businessFlow: string; }
export const getDashboardCostByYear = (year: number): Promise<{ flows: CostByYearItem[]; tasks: TaskCostByYearItem[]; year: number }> =>
  api.get(`/dashboard/cost-by-year?year=${year}`).then((r) => r.data);

export interface CapabilityCostByYearItem extends CostByYearItem { flowCount: number; }
export const getDashboardCapabilityCostByYear = (year: number): Promise<{ capabilities: CapabilityCostByYearItem[]; year: number }> =>
  api.get(`/dashboard/capability-cost-by-year?year=${year}`).then((r) => r.data);

export const getDashboardServerLocationPoints = (): Promise<{
  totalServers: number;
  points: Array<{
    _id: string;
    name: string;
    hostName?: string | null;
    ipAddress?: string | null;
    location?: string | null;
    environment?: string | null;
    operationalStatus?: string | null;
    internetFacing?: string | null;
    healthNotes?: Array<{ label: string }>;
    linkedApplications?: Array<{
      correlationId?: string | null;
      name?: string | null;
      acronym?: string | null;
    }>;
  }>;
}> => api.get('/dashboard/server-location-points').then((r) => r.data);

// Fetches fresh Jira data every call — no client-side caching — since this
// is meant to run once, on demand, when the Process Change Radar tab is
// opened (see ProcessChangeRadar.tsx). A non-2xx response (Jira not
// configured, or its custom fields not found) still comes back as JSON on
// err.response.data — read `.error` there for the message to show the user.
// One scorecard per business process flow for the Dashboard tab's tiles —
// security/defect risk, SOX controls & deviations, TCO (server/routes/dashboard.js).
export const getFlowScorecards = (): Promise<FlowScorecardsResponse> =>
  api.get('/dashboard/flow-scorecards').then((r) => r.data);

export const getIntegrationMap = (fresh = false): Promise<IntegrationMapResponse> =>
  api.get('/integration-map', { params: fresh ? { fresh: 1 } : undefined }).then((r) => r.data as IntegrationMapResponse);

export const getBusinessMetrics = (hours = 24): Promise<BusinessMetricsResponse> =>
  api.get('/business-kpis/metrics', { params: { hours } }).then((r) => r.data as BusinessMetricsResponse);

export const getVehiclesSold = (hours = 24): Promise<VehiclesSoldResponse> =>
  api.get('/business-kpis/vehicles-sold', { params: { hours } }).then((r) => r.data as VehiclesSoldResponse);

export const getLiveLineage = (minutes = 15, domain?: string): Promise<LiveLineageResponse> =>
  api.get('/live-lineage', { params: { minutes, ...(domain ? { domain } : {}) } }).then((r) => r.data as LiveLineageResponse);

export const getUndefinedProcesses = (fresh = false, hours = 6, idleMinutes = 5): Promise<UndefinedProcessesResponse> =>
  api.get('/undefined-processes', { params: { hours, idleMinutes, ...(fresh ? { fresh: 1 } : {}) } }).then((r) => r.data as UndefinedProcessesResponse);

export const getDiscoveredProcesses = (fresh = false, hours = 24): Promise<DiscoveredProcessesResponse> =>
  api.get('/discovered-processes', { params: { hours, ...(fresh ? { fresh: 1 } : {}) } }).then((r) => r.data as DiscoveredProcessesResponse);

export const getApiSequence = (diagramId: string): Promise<ApiSequenceResponse> =>
  api.get(`/integration-map/sequence/${encodeURIComponent(diagramId)}`).then((r) => r.data as ApiSequenceResponse);

export const getProcessChangeRadar = (): Promise<ProcessChangeRadarResponse> =>
  api.get('/process-change-radar').then((r) => r.data);

// Jira work rolled up per flow (server/services/jiraFlowAggregates.js; same
// jeopardy rules as the Heat Map). Cached 2 minutes on the server.
export interface JiraFlowAggregate {
  diagramId: string; name: string; domain: string;
  issueCount: number;
  storyPoints: { total: number; onTrack: number; dueSoon7: number; overdue: number; devDays: number; unestimatedIssues: number };
  late: { issues: number; points: number; maxDaysOverdue: number; avgDaysOverdue: number; oldest: { key: string; summary: string; dueDate: string; daysOverdue: number; assignee: string | null } | null };
  dueSoon7: { issues: number; points: number };
  userStories: { issues: number; points: number; lateIssues: number; latePoints: number };
  noDueDate: number;
  jeopardyRatio: number;
  latePointsPct: number;
  rag: 'red' | 'amber' | 'green';
  nearestDue: string | null;
}
export const getJiraFlowAggregates = (): Promise<{ configured: boolean; generatedAt: string; flows: JiraFlowAggregate[] }> =>
  api.get('/process-change-radar/flow-aggregates').then((r) => r.data);

// Upserted by ProcessChangeHeatMap.tsx every time it loads — see
// server/models/ProcessChangeSnapshot.js for why this posts the already-
// computed rollup rather than asking the server to re-derive it.
export const saveProcessChangeSnapshot = (snapshot: ProcessChangeSnapshot): Promise<ProcessChangeSnapshot> =>
  api.post('/process-change-radar/snapshot', snapshot).then((r) => r.data);

export const getProcessChangeHistory = (): Promise<ProcessChangeSnapshot[]> =>
  api.get('/process-change-radar/history').then((r) => r.data);

// Runs server/services/processOptimizerAgent.js against one flow — a real
// multi-turn Claude tool-use loop, so this can take 1-3 minutes. No custom
// timeout override: the shared `api` instance has none set, so axios waits
// as long as the server takes. A non-2xx response (Anthropic not
// configured) comes back as JSON on err.response.data — read `.error` there.
export const runProcessOptimizerAnalysis = (diagramId: string): Promise<ProcessOptimizationProposal> =>
  api.post(`/process-optimizer/analyze/${diagramId}`).then((r) => r.data);

export const getProcessOptimizerProposals = (diagramId: string): Promise<ProcessOptimizationProposal[]> =>
  api.get(`/process-optimizer/proposals?diagramId=${diagramId}`).then((r) => r.data);

export default api;

export const getFlowEfficiency = (hours = 24): Promise<FlowEfficiencyResponse> =>
  api.get('/business-kpis/flow-efficiency', { params: { hours } }).then((r) => r.data as FlowEfficiencyResponse);

// ─── User activity (server/services/activityLog.js) ───
export interface ActivityEventInput {
  kind: 'view' | 'action';
  action: string;
  detail?: string;
  target?: { kind: string; id: string; name?: string };
  at: number;
}
export const postActivity = (events: ActivityEventInput[]): Promise<{ recorded: number }> =>
  api.post('/activity', { sentAt: Date.now(), events }).then((r) => r.data);

export interface UserSessionSummary {
  id: string;
  userId: string;
  displayName: string;
  role: string | null;
  authMode: string;
  loginAt: string;
  lastActivityAt: string;
  logoutAt: string | null;
  expiresAt: string;
  status: 'active' | 'idle' | 'signed out' | 'expired';
  durationMs: number;
  ip: string;
  userAgent: string;
  activityCount: number;
  viewCount: number;
  changeCount: number;
}
export interface UserActivityEvent {
  id: string;
  at: string;
  kind: 'auth' | 'view' | 'change' | 'action';
  action: string;
  detail: string;
  method: string;
  path: string;
  status: number | null;
  durationMs: number | null;
  target: { kind: string; id: string; name: string } | null;
}
export interface UserSessionsResponse {
  generatedAt: string;
  days: number;
  summary: { users: number; sessions: number; activeNow: number; views: number; changes: number; failedSignIns: number };
  loginsByDay: Record<string, number>;
  sessions: UserSessionSummary[];
  failedSignIns: { id: string; userId: string; at: string; reason: string; ip: string }[];
  users: string[];
}
export const getUserSessions = (days = 7, userId?: string): Promise<UserSessionsResponse> =>
  api.get('/admin/activity/sessions', { params: { days, ...(userId ? { userId } : {}) } }).then((r) => r.data);
export const getUserSessionDetail = (id: string): Promise<{ session: UserSessionSummary; activities: UserActivityEvent[] }> =>
  api.get(`/admin/activity/sessions/${encodeURIComponent(id)}`).then((r) => r.data);

// ─── Ask BIQ (server/routes/assistant.js) ───
export interface AskBiqRef { kind: 'flow' | 'app' | 'control' | 'jira'; id: string; name?: string; url?: string }
export interface AskBiqTool { name: string; label: string; ok?: boolean; error?: string }
export interface AskBiqTurn { role: 'user' | 'assistant'; text: string; refs?: AskBiqRef[]; tools?: AskBiqTool[]; at?: string }
export type AskBiqEvent =
  | { type: 'meta'; conversationId: string; model: string }
  | { type: 'text'; delta: string }
  | { type: 'tool'; id: string; name: string; label: string; status: 'running' | 'done' | 'error'; error?: string }
  | { type: 'done'; refs: AskBiqRef[]; tools: AskBiqTool[] }
  | { type: 'error'; message: string; code?: string | null };

export const getAskBiqStatus = (): Promise<{ configured: boolean; model: string }> =>
  api.get('/assistant/status').then((r) => r.data);
export const getAskBiqConversations = (): Promise<Array<{ id: string; title: string; updatedAt: string }>> =>
  api.get('/assistant/conversations').then((r) => r.data);
export const getAskBiqConversation = (id: string): Promise<{ id: string; title: string; turns: AskBiqTurn[] }> =>
  api.get(`/assistant/conversations/${encodeURIComponent(id)}`).then((r) => r.data);
export const deleteAskBiqConversation = (id: string): Promise<void> =>
  api.delete(`/assistant/conversations/${encodeURIComponent(id)}`).then(() => undefined);

/** Ask a question; events stream in through onEvent (server-sent events over fetch). */
export async function askBiq(
  body: { conversationId?: string | null; message: string; context?: Record<string, string | undefined> },
  onEvent: (event: AskBiqEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null);
    onEvent({ type: 'error', message: err?.error || `Ask BIQ failed (HTTP ${res.status})`, code: err?.code || null });
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const data = chunk.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
      if (data) { try { onEvent(JSON.parse(data)); } catch { /* ignore a malformed event */ } }
    }
  }
}

// ─── Vendor support lifecycle (server/services/supportLifecycle.js) ───
export type SupportRating = 'red' | 'amber' | 'green' | 'no data';
export interface SupportCheckpoint {
  label: string; date: string;
  hardware: number; os: number; software: number;
  serversAffected: number; serversPct: number; softwarePct: number; appsAffected: number; outOfWarranty: number;
}
export interface SupportTimelinePoint { date: string; hardware: number; os: number; software: number; serversAffected: number }
export interface SupportDriver {
  kind: 'hardware' | 'os' | 'software'; vendor: string; product: string; version: string;
  installs: number; unsupportedNow: number; earliest: string | null; latest: string | null; contractExpired: number; apps: string[];
}
export interface SupportTotals { servers: number; software: number; unknownDates: number }
export interface SupportFlow {
  diagramId: string; name: string; domain: string; applications: string[]; uncataloguedApplications: string[];
  totals: SupportTotals; checkpoints: SupportCheckpoint[]; rating: SupportRating;
  nextLoss: { date: string; kind: string; vendor: string; product: string; version: string; asset: string } | null;
  timeline: SupportTimelinePoint[]; drivers?: SupportDriver[];
}
export interface SupportResponse {
  asOf: string; years: number; catalogLoadedAt: string;
  sources: Record<'hardware' | 'os' | 'software', string>; ratingRule: string;
  landscape: { scope: string; totals: SupportTotals; checkpoints: SupportCheckpoint[]; timeline: SupportTimelinePoint[]; drivers: SupportDriver[]; ratings: Record<SupportRating, number> };
  byDomain: { domain: string; flows: number; ratings: Record<SupportRating, number> }[];
  flows: SupportFlow[];
}
export interface SupportAsset {
  kind: 'hardware' | 'os' | 'software'; asset: string; serverId: string; softwareId: string | null; application: string;
  vendor: string; product: string; version: string; endDate: string | null; dateBasis: string; contract: string | null;
  warrantyEnd: string | null; status: 'unsupported' | 'upcoming';
}
export interface SupportProduct {
  key: string; kind: 'hardware' | 'os' | 'software'; vendor: string; product: string; version: string;
  endOfSupportEarliest: string | null; endOfSupportLatest: string | null; installs: number; unknownDates: number;
  contractExpired: number; applicationCount: number; status: string; dateBasis: string | null;
  override: { date: string; note: string | null; by: string | null; at: string | null } | null;
  firstSeenAt: string; lastSyncedAt: string; history: { at: string; field: string; from: string | null; to: string | null; by?: string; note?: string }[];
}
export const getVendorSupport = (params: { diagramId?: string; drivers?: boolean; asOf?: string } = {}): Promise<SupportResponse> =>
  api.get('/support-lifecycle/flows', { params: { ...params, drivers: params.drivers ? 1 : undefined } }).then((r) => r.data as SupportResponse);
export const getVendorSupportAssets = (diagramId: string, years = 3): Promise<{ name: string; asOf: string; horizon: string; count: number; assets: SupportAsset[] }> =>
  api.get(`/support-lifecycle/flows/${encodeURIComponent(diagramId)}/assets`, { params: { years } }).then((r) => r.data);
export interface SupportSummary {
  totals: SupportTotals; checkpoints: SupportCheckpoint[]; rating: SupportRating;
  nextLoss: SupportFlow['nextLoss']; drivers: SupportDriver[];
}
export interface SupportApplicationSummary extends Partial<SupportSummary> {
  acronym: string; appIds?: string[]; name?: string; catalogued: boolean; rating: SupportRating;
}
export interface DiagramSupportResponse {
  diagramId: string; name: string; asOf: string; ratingRule: string;
  flow: SupportSummary & { uncataloguedApplications: string[] };
  /** Keyed by lower-cased application acronym (as task application rows name them). */
  byApplication: Record<string, SupportApplicationSummary>;
}
export const getDiagramVendorSupport = (diagramId: string): Promise<DiagramSupportResponse> =>
  api.get(`/support-lifecycle/diagram/${encodeURIComponent(diagramId)}`).then((r) => r.data as DiagramSupportResponse);
export interface ApplicationSupport {
  acronym: string; name: string; rating: SupportRating;
  servers?: number; software?: number;
  now?: { serversAffected: number; serversPct: number; software: number; softwarePct: number };
  in1y?: { serversAffected: number; serversPct: number; software: number; softwarePct: number };
  nextLoss?: { date: string; kind: string; product: string; version: string } | null;
}
/** Every catalogued application's vendor support, keyed by lower-cased acronym. */
export const getApplicationSupportIndex = (): Promise<{ asOf: string; byAcronym: Record<string, ApplicationSupport> }> =>
  api.get('/support-lifecycle/applications').then((r) => r.data);
export const getVendorSupportProducts = (): Promise<SupportProduct[]> =>
  api.get('/support-lifecycle/products').then((r) => r.data as SupportProduct[]);
export const setVendorSupportOverride = (key: string, date: string | null, note?: string): Promise<{ success: boolean }> =>
  api.put('/support-lifecycle/products/override', { key, date, note }).then((r) => r.data);
