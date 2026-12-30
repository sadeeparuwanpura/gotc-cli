import { api, query } from './client';
import type {
  CalculationDTO,
  CreatedGarmentDTO,
  FabricDTO,
  FabricListResponse,
  GarmentDTO,
  GarmentListResponse,
  GarmentStatus,
  ImportMode,
  ImportReport,
  ImportRowInput,
  MachineSetupMode,
  MachineTypeDTO,
  MachineTypeListResponse,
  NextStyleNumberResponse,
  OperationDTO,
  OrderDTO,
  OrderListResponse,
  PlmImportReport,
  PlmRowInput,
  PositionName,
  Role,
  RolePermissionRow,
  RoundingMode,
  SessionResponse,
  TexCountDTO,
  TexCountListResponse,
  ThreadDTO,
  ThreadListResponse,
  ThreadStockGroupResponse,
  ThreadStockGrouping,
  ThreadStockResponse,
  ThreadSummaryResponse,
  UserListItem,
  UserListResponse
} from './types';

/** Every call the screens make, in one place. Thin wrappers — no logic. */

// --- auth -------------------------------------------------------------------

export const login = (email: string, password: string): Promise<SessionResponse> =>
  api.post<SessionResponse>('/auth/login', { email, password });

export const logout = (): Promise<void> => api.post<void>('/auth/logout');

export const fetchSession = (signal?: AbortSignal): Promise<SessionResponse> =>
  api.get<SessionResponse>('/auth/me', signal);

// --- users and permissions --------------------------------------------------

export interface ListParams {
  page?: number;
  limit?: number;
  q?: string;
}

/** Big enough to cover every select that needs the whole set in one request. */
export const WHOLE_SET: ListParams = { page: 1, limit: 200 };

export const fetchUsers = (
  params: ListParams = {},
  signal?: AbortSignal
): Promise<UserListResponse> => api.get<UserListResponse>(`/users${query({ ...params })}`, signal);

export const createUser = (input: {
  name: string;
  email: string;
  role: Role;
}): Promise<UserListItem> => api.post<UserListItem>('/users', input);

export const updateUser = (
  id: string,
  input: { name?: string; email?: string; role?: Role; active?: boolean }
): Promise<UserListItem> => api.patch<UserListItem>(`/users/${id}`, input);

export const deleteUser = (id: string): Promise<void> => api.delete(`/users/${id}`);

export const fetchRolePermissions = (signal?: AbortSignal): Promise<RolePermissionRow[]> =>
  api.get<RolePermissionRow[]>('/role-permissions', signal);

export const updateRolePermissions = (
  role: Role,
  permissions: Record<string, boolean>
): Promise<RolePermissionRow> =>
  api.patch<RolePermissionRow>(`/role-permissions/${role}`, { permissions });

// --- threads ----------------------------------------------------------------

export const fetchThreads = (
  params: ListParams & { garmentId?: string } = {},
  signal?: AbortSignal
): Promise<ThreadListResponse> =>
  api.get<ThreadListResponse>(`/threads${query({ ...params })}`, signal);

export interface ThreadInput {
  brand: string;
  ticket: number;
  composition: string;
  coneYieldM: number;
  unitPrice?: number;
  /** CR-GOTC-03 R1 — null clears it. */
  texCountId?: string | null;
}

export const createThread = (input: ThreadInput): Promise<ThreadDTO> =>
  api.post<ThreadDTO>('/threads', input);

export const updateThread = (id: string, input: Partial<ThreadInput>): Promise<ThreadDTO> =>
  api.patch<ThreadDTO>(`/threads/${id}`, input);

export const deleteThread = (id: string): Promise<void> => api.delete(`/threads/${id}`);

// --- Tex counts (CR-GOTC-03 R1) ---------------------------------------------

export const fetchTexCounts = (
  params: ListParams = {},
  signal?: AbortSignal
): Promise<TexCountListResponse> =>
  api.get<TexCountListResponse>(`/tex-counts${query({ ...params })}`, signal);

export interface TexCountInput {
  tex: number;
  description: string;
}

export const createTexCount = (input: TexCountInput): Promise<TexCountDTO> =>
  api.post<TexCountDTO>('/tex-counts', input);

export const updateTexCount = (id: string, input: TexCountInput): Promise<TexCountDTO> =>
  api.patch<TexCountDTO>(`/tex-counts/${id}`, input);

export const deleteTexCount = (id: string): Promise<void> => api.delete(`/tex-counts/${id}`);

// --- machine types ----------------------------------------------------------

export const fetchMachineTypes = (
  params: ListParams = {},
  signal?: AbortSignal
): Promise<MachineTypeListResponse> =>
  api.get<MachineTypeListResponse>(`/machine-types${query({ ...params })}`, signal);

export const updatePositionRatio = (
  machineTypeId: string,
  positionId: string,
  consumptionRatio: number
): Promise<MachineTypeDTO> =>
  api.patch<MachineTypeDTO>(`/machine-types/${machineTypeId}/positions/${positionId}`, {
    consumptionRatio
  });

export interface MachinePositionInput {
  position: PositionName;
  count: number;
  consumptionRatio: number;
}

export interface MachineTypeInput {
  name: string;
  code: string;
  colour: string;
  positions: MachinePositionInput[];
}

export const createMachineType = (input: MachineTypeInput): Promise<MachineTypeDTO> =>
  api.post<MachineTypeDTO>('/machine-types', input);

/**
 * Sending `positions` mints new position ids server-side, which clears the thread map of
 * every operation on this machine, on every garment. Omit the key to edit only the
 * identity fields.
 */
export const updateMachineType = (
  id: string,
  input: Partial<MachineTypeInput>
): Promise<MachineTypeDTO> => api.patch<MachineTypeDTO>(`/machine-types/${id}`, input);

export const deleteMachineType = (id: string): Promise<void> => api.delete(`/machine-types/${id}`);

// --- fabrics ----------------------------------------------------------------

export const fetchFabrics = (
  params: ListParams = {},
  signal?: AbortSignal
): Promise<FabricListResponse> =>
  api.get<FabricListResponse>(`/fabrics${query({ ...params })}`, signal);

export interface FabricInput {
  name: string;
  composition: string;
  gsm: number | null;
  colour: string;
  supplier: string;
}

export const createFabric = (input: FabricInput): Promise<FabricDTO> =>
  api.post<FabricDTO>('/fabrics', input);

export const updateFabric = (id: string, input: FabricInput): Promise<FabricDTO> =>
  api.patch<FabricDTO>(`/fabrics/${id}`, input);

export const deleteFabric = (id: string): Promise<void> => api.delete(`/fabrics/${id}`);

// --- garments ---------------------------------------------------------------

export const fetchGarments = (
  params: ListParams = {},
  signal?: AbortSignal
): Promise<GarmentListResponse> =>
  api.get<GarmentListResponse>(`/garments${query({ ...params })}`, signal);

export const fetchGarment = (id: string, signal?: AbortSignal): Promise<GarmentDTO> =>
  api.get<GarmentDTO>(`/garments/${id}`, signal);

export const fetchNextStyleNumber = (signal?: AbortSignal): Promise<NextStyleNumberResponse> =>
  api.get<NextStyleNumberResponse>('/garments/next-style-number', signal);

export interface GarmentInput {
  name: string;
  styleNumber: string;
  buyer: string;
  orderQuantity: number;
  wastagePercent: number;
  fabrics: { fabricId: string; parts: string[] }[];
  garmentType?: string;
  season?: string;
  sizeRange?: string;
  status?: string;
  description?: string;
  /** CR-GOTC-04 R3 — `''` deletes it. */
  threadMatchingRequirements?: string;
  copyOperationsFrom?: string;
}

export type GarmentFabricInput = { fabricId: string; parts: string[] };

export const createGarment = (input: GarmentInput): Promise<CreatedGarmentDTO> =>
  api.post<CreatedGarmentDTO>('/garments', input);

/** Status is absent by design — a style moves through the two endpoints below. */
export const updateGarment = (
  id: string,
  input: Partial<Omit<GarmentInput, 'copyOperationsFrom' | 'status'>>
): Promise<GarmentDTO> => api.patch<GarmentDTO>(`/garments/${id}`, input);

/**
 * CR-GOTC-04 R4 — the style's whole fabric list, replacing the one it has. Gated by `fabrics`
 * ("library CRUD and part assignment"), not `info`, so it has its own route.
 */
export const setGarmentFabrics = (id: string, fabrics: GarmentFabricInput[]): Promise<GarmentDTO> =>
  api.patch<GarmentDTO>(`/garments/${id}/fabrics`, { fabrics });

export const approveGarment = (id: string): Promise<GarmentDTO> =>
  api.post<GarmentDTO>(`/garments/${id}/approve`);

export const setGarmentStatus = (id: string, status: GarmentStatus): Promise<GarmentDTO> =>
  api.post<GarmentDTO>(`/garments/${id}/status`, { status });

export const duplicateGarment = (id: string): Promise<CreatedGarmentDTO> =>
  api.post<CreatedGarmentDTO>(`/garments/${id}/duplicate`);

export const deleteGarment = (id: string): Promise<void> => api.delete(`/garments/${id}`);

export interface CalculationPreview {
  quantity?: number;
  wastagePercent?: number;
  roundingMode?: RoundingMode;
  /** CR-GOTC-04 R2 — the cone order a sample room or production line order would make. */
  setupMode?: MachineSetupMode;
}

export const fetchCalculation = (
  id: string,
  preview: CalculationPreview = {},
  signal?: AbortSignal
): Promise<CalculationDTO> =>
  api.get<CalculationDTO>(`/garments/${id}/calculation${query({ ...preview })}`, signal);

// --- operations -------------------------------------------------------------

export const fetchOperations = (garmentId: string, signal?: AbortSignal): Promise<OperationDTO[]> =>
  api.get<OperationDTO[]>(`/garments/${garmentId}/operations`, signal);

export const createOperation = (
  garmentId: string,
  input: { name?: string; machineTypeId?: string | null; seamLengthCm?: number }
): Promise<OperationDTO> => api.post<OperationDTO>(`/garments/${garmentId}/operations`, input);

export const updateOperation = (
  id: string,
  input: {
    name?: string;
    machineTypeId?: string | null;
    seamLengthCm?: number;
    notes?: string;
    colourCode?: string;
    machines?: number;
    section?: string;
  }
): Promise<OperationDTO> => api.patch<OperationDTO>(`/operations/${id}`, input);

export const updateOperationThread = (
  id: string,
  body: {
    positionId: string;
    threadId?: string | null;
    threadsPerPosition?: 1 | 2;
    colour?: string | null;
  }
): Promise<OperationDTO> => api.patch<OperationDTO>(`/operations/${id}/threads`, body);

export const reorderOperations = (
  garmentId: string,
  orderedIds: string[]
): Promise<OperationDTO[]> =>
  api.patch<OperationDTO[]>(`/garments/${garmentId}/operations/order`, { orderedIds });

export const deleteOperation = (id: string): Promise<void> => api.delete(`/operations/${id}`);

// --- operations import (R2) --------------------------------------------------

export interface ImportOperationsInput {
  mode: ImportMode;
  dryRun: boolean;
  rows: ImportRowInput[];
}

export const importOperations = (
  garmentId: string,
  body: ImportOperationsInput
): Promise<ImportReport> => api.post<ImportReport>(`/garments/${garmentId}/operations/import`, body);

/**
 * Downloads the `.xlsx` template and saves it through a temporary `<a download>` — the
 * server's `Content-Disposition` filename travels with the blob, so the client does not
 * have to reconstruct `<STYLE>-operations.xlsx` itself.
 */
export async function downloadOperationsTemplate(garmentId: string): Promise<void> {
  const { blob, filename } = await api.getBlob(`/garments/${garmentId}/operations/template`);
  saveBlob(blob, filename);
}

/** Saves a downloaded file through a temporary `<a download>`. */
function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// --- cone orders ------------------------------------------------------------

export const fetchOrders = (
  filter: { status?: string; q?: string; page?: number; limit?: number },
  signal?: AbortSignal
): Promise<OrderListResponse> =>
  api.get<OrderListResponse>(
    `/orders${query({
      status: filter.status === 'All' ? undefined : filter.status,
      q: filter.q,
      page: filter.page,
      limit: filter.limit
    })}`,
    signal
  );

export const fetchOrder = (id: string, signal?: AbortSignal): Promise<OrderDTO> =>
  api.get<OrderDTO>(`/orders/${id}`, signal);

export const createOrder = (input: {
  garmentId: string;
  quantity?: number;
  wastagePercent?: number;
  roundingMode?: RoundingMode;
  /** CR-GOTC-04 R2 — the sample room or the production line. */
  setupMode?: MachineSetupMode;
}): Promise<OrderDTO> => api.post<OrderDTO>('/orders', input);

export const submitOrder = (id: string): Promise<OrderDTO> =>
  api.post<OrderDTO>(`/orders/${id}/submit`);

export const approveOrder = (id: string): Promise<OrderDTO> =>
  api.post<OrderDTO>(`/orders/${id}/approve`);

export const rejectOrder = (id: string, note?: string): Promise<OrderDTO> =>
  api.post<OrderDTO>(`/orders/${id}/reject`, note === undefined ? {} : { note });

export const placeOrder = (id: string, note?: string): Promise<OrderDTO> =>
  api.post<OrderDTO>(`/orders/${id}/place`, note === undefined ? {} : { note });

/** CR-GOTC-02 R1 — Admin only, at any status. */
export const deleteOrder = (id: string): Promise<void> => api.delete(`/orders/${id}`);

/** CR-GOTC-02 R2 — one count per order line, named by its snapshot thread id and colour. */
export interface RemainingInput {
  lines: { threadId: string; colour: string; cones: number }[];
  note?: string;
}

/** Ordered → Completed: production has closed and the left-over cones are counted. */
export const completeOrder = (id: string, input: RemainingInput): Promise<OrderDTO> =>
  api.post<OrderDTO>(`/orders/${id}/complete`, input);

/**
 * One order line counted from the thread stock screen — as cones used or cones left, exactly
 * one of the two. The server works out the other, and completes the order once every line on
 * it is counted.
 */
export const countOrderLine = (
  orderId: string,
  input: { threadId: string; colour: string } & ({ usedCones: number } | { remainingCones: number })
): Promise<OrderDTO> => api.patch<OrderDTO>(`/orders/${orderId}/line-count`, input);

/** Corrects the count on an order that is already completed. */
export const updateRemaining = (id: string, input: RemainingInput): Promise<OrderDTO> =>
  api.patch<OrderDTO>(`/orders/${id}/remaining`, input);

// --- thread stock (CR-GOTC-02 R2) --------------------------------------------

export const fetchThreadStock = (
  params: ListParams = {},
  signal?: AbortSignal
): Promise<ThreadStockResponse> =>
  api.get<ThreadStockResponse>(`/thread-stock${query({ ...params })}`, signal);

/** CR-GOTC-05 — the same register by colour, style or order. */
export const fetchThreadStockGroups = (
  by: ThreadStockGrouping,
  params: ListParams = {},
  signal?: AbortSignal
): Promise<ThreadStockGroupResponse> =>
  api.get<ThreadStockGroupResponse>(`/thread-stock/groups${query({ by, ...params })}`, signal);

// --- garment thread summary (CR-GOTC-06) --------------------------------------

export const fetchThreadSummary = (
  params: ListParams = {},
  signal?: AbortSignal
): Promise<ThreadSummaryResponse> =>
  api.get<ThreadSummaryResponse>(`/thread-summary${query({ ...params })}`, signal);

/** One style's thread summary as an Excel sheet, saved as `<STYLE>-thread-summary.xlsx`. */
export async function downloadThreadSummary(garmentId: string): Promise<void> {
  const { blob, filename } = await api.getBlob(`/garments/${garmentId}/thread-summary/export`);
  saveBlob(blob, filename);
}

// --- PLM import and export (CR-GOTC-02 R3) -------------------------------------

export interface ImportPlmInput {
  mode: ImportMode;
  dryRun: boolean;
  /** One colour for every operation — the PLM carries none. */
  colourCode: string;
  rows: PlmRowInput[];
}

export const importPlmOperations = (
  garmentId: string,
  body: ImportPlmInput
): Promise<PlmImportReport> =>
  api.post<PlmImportReport>(`/garments/${garmentId}/operations/import-plm`, body);

/** The garment's operations in the PLM's own layout, saved as `<STYLE>-PLM.xlsx`. */
export async function downloadPlmExport(garmentId: string): Promise<void> {
  const { blob, filename } = await api.getBlob(`/garments/${garmentId}/operations/plm-export`);
  saveBlob(blob, filename);
}
