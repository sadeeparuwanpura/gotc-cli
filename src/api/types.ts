/**
 * Hand-mirrored from `gotc-server/src/dto/api-types.ts`.
 *
 * DTOs only, no logic. When a zod schema or a DTO changes on the server, update this file
 * in the same session — two local repositories do not justify a published package, but
 * they do require the mirror to be kept honest.
 */

// --- domain vocabulary ------------------------------------------------------

export const ROLES = ['ADMIN', 'FABRIC_TECH', 'GARMENT_TECH', 'PROJECT_MANAGER'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'info',
  'fabrics',
  'operations',
  'master',
  'orders',
  'approve',
  'users'
] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type PermissionMap = Record<Permission, boolean>;

export const POSITIONS = ['NEEDLE', 'UPPER_LOOPER', 'LOWER_LOOPER', 'BOBBIN', 'SPREADER'] as const;
export type PositionName = (typeof POSITIONS)[number];

export const GARMENT_STATUSES = ['Draft', 'In development', 'Approved'] as const;
export type GarmentStatus = (typeof GARMENT_STATUSES)[number];

export const ORDER_STATUSES = [
  'Draft',
  'Pending approval',
  'Approved',
  'Ordered',
  'Completed',
  'Rejected'
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * CR-GOTC-02 R1 — the one role that may delete a garment, cone order, thread, machine type or
 * fabric. Fixed, not a matrix cell: the server checks the role itself.
 */
export const DELETE_ROLE: Role = 'ADMIN';

/** CR-GOTC-06 — how long an operation's body part may be, mirrored from the server's `constants/domain.ts`. */
export const BODY_PART_MAX = 60;

/**
 * CR-GOTC-02 R3 — the PLM operation-breakdown columns, mirrored from the server's
 * `constants/domain.ts`. The import matches a sheet's headers to these loosely; the export
 * writes them exactly.
 */
export const PLM_COLUMNS = [
  { key: 'sequence', header: 'Sequence Number' },
  { key: 'description', header: 'Operation Description' },
  { key: 'machineCode', header: 'Machine Code' },
  { key: 'machineConversion', header: 'Machine Conversion' },
  { key: 'stitchCount', header: 'Stitch Count' },
  { key: 'stitchCountUom', header: 'Stitch Count UOM' },
  { key: 'needleType', header: 'Needle Type' },
  { key: 'needleSize', header: 'Needle Size' },
  { key: 'needleThread', header: 'Needle Thread - Size/Type' },
  { key: 'bobbinThread', header: 'Bobbin Thread - Size/Type' },
  { key: 'spreaderThread', header: 'Spreader Thread - Size/Type' },
  { key: 'cutAllowance', header: 'Cut Allowance' },
  { key: 'seamFinishWidth', header: 'Seam Finish Width' },
  { key: 'seamAllowance', header: 'Seam Allowance' },
  { key: 'footSize', header: 'Foot Size' },
  { key: 'footPressure', header: 'Foot Pressure' },
  { key: 'trims', header: 'Trims' },
  { key: 'feedDogHeight', header: 'Feed Dog Height' },
  { key: 'threadTension', header: 'Thread Tension' },
  { key: 'bindingFolderType', header: 'Binding Folder Type' },
  { key: 'attachment', header: 'Attachment' },
  { key: 'comment', header: 'Comment' },
  { key: 'criticalOperation', header: 'Is Critical Operation' },
  { key: 'seamLengthCm', header: 'Seam Length (cm)' },
  { key: 'colourCode', header: 'Colour Code' }
] as const;
export type PlmColumnKey = (typeof PLM_COLUMNS)[number]['key'];

/** The PLM text fields an operation keeps — mirrors `PLM_SPEC_FIELDS` on the server. */
export const PLM_SPEC_FIELDS = [
  'machineCode',
  'machineConversion',
  'stitchCount',
  'stitchCountUom',
  'needleType',
  'needleSize',
  'needleThread',
  'bobbinThread',
  'spreaderThread',
  'cutAllowance',
  'seamFinishWidth',
  'seamAllowance',
  'footSize',
  'footPressure',
  'trims',
  'feedDogHeight',
  'threadTension',
  'bindingFolderType',
  'attachment'
] as const;
export type PlmSpecField = (typeof PLM_SPEC_FIELDS)[number];

export const ROUNDING_MODES = ['PER_THREAD', 'PER_THREAD_PLUS_SAFETY', 'ORDER_TOTAL'] as const;
export type RoundingMode = (typeof ROUNDING_MODES)[number];

// --- paging -----------------------------------------------------------------

/** Every list endpoint answers in this envelope. */
export interface Paginated<T> {
  items: T[];
  /** Matching the filter, before paging. */
  total: number;
  page: number;
  limit: number;
}

// --- auth -------------------------------------------------------------------

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  roleLabel: string;
}

export interface SessionResponse {
  user: UserSummary;
  permissions: PermissionMap;
}

// --- users and permissions --------------------------------------------------

export interface UserListItem extends UserSummary {
  active: boolean;
  activity: { created: number; approved: number };
}

export type UserListResponse = Paginated<UserListItem>;

export interface RolePermissionRow {
  role: Role;
  roleLabel: string;
  permissions: PermissionMap;
  userCount: number;
}

// --- threads ----------------------------------------------------------------

export interface ThreadUsage {
  styles: number;
  /** Only present when the request carried `?garmentId=`. */
  operationsOnGarment?: number;
}

export interface ThreadDTO {
  id: string;
  brand: string;
  /** Inverse weight — a higher ticket is a finer thread. */
  ticket: number;
  composition: string;
  coneYieldM: number;
  unitPrice: number;
  /** CR-GOTC-03 R1 — the Tex count this thread points at, or null when none is set. */
  texCountId: string | null;
  /** That Tex count's size. Null with `texCountId`. */
  tex: number | null;
  active: boolean;
  usage: ThreadUsage;
}

export type ThreadListResponse = Paginated<ThreadDTO>;

// --- Tex counts (CR-GOTC-03 R1) ---------------------------------------------

export interface TexCountDTO {
  id: string;
  /** Direct weight — grams per 1,000 m, so a higher Tex is a heavier thread. */
  tex: number;
  description: string;
  /** `<brand> <ticket>` of every thread set to this Tex count (CR-GOTC-06 — brand first). */
  usedOn: string[];
}

export type TexCountListResponse = Paginated<TexCountDTO>;

// --- machine types ----------------------------------------------------------

export interface MachinePositionDTO {
  id: string;
  position: PositionName;
  count: number;
  consumptionRatio: number;
}

export interface MachineTypeUsage {
  operations: number;
  styles: number;
}

export interface MachineTypeDTO {
  id: string;
  name: string;
  code: string;
  colour: string;
  positions: MachinePositionDTO[];
  totalThreads: number;
  active: boolean;
  /** Operations and distinct styles sitting on this machine type. */
  usage: MachineTypeUsage;
}

export type MachineTypeListResponse = Paginated<MachineTypeDTO>;

// --- fabrics ----------------------------------------------------------------

export interface FabricDTO {
  id: string;
  name: string;
  composition: string;
  gsm: number | null;
  colour: string;
  supplier: string;
  usedOn: string[];
}

export type FabricListResponse = Paginated<FabricDTO>;

// --- garments ---------------------------------------------------------------

export interface MachineTypeToken {
  id: string;
  name: string;
  code: string;
  colour: string;
}

export interface GarmentListItem {
  id: string;
  name: string;
  styleNumber: string;
  garmentType: string;
  buyer: string;
  season: string;
  orderQuantity: number;
  status: GarmentStatus;
  /** Null unless the style is approved. */
  approvedByName: string | null;
  operationCount: number;
  machineTypesUsed: MachineTypeToken[];
  /** PER_THREAD preview; null when nothing is assignable. */
  totalCones: number | null;
  orderCount: number;
}

export interface GarmentListResponse extends Paginated<GarmentListItem> {
  /** Operations across the whole filter — the header reads "<n> styles · <n> operations". */
  operationTotal: number;
}

export interface GarmentFabricDTO {
  id: string;
  fabricId: string;
  name: string;
  composition: string;
  gsm: number | null;
  colour: string;
  supplier: string;
  parts: string[];
}

export interface GarmentDTO {
  id: string;
  name: string;
  styleNumber: string;
  garmentType: string;
  buyer: string;
  season: string;
  orderQuantity: number;
  sizeRange: string;
  status: GarmentStatus;
  wastagePercent: number;
  description: string;
  /**
   * CR-GOTC-04 R3 — entered by hand; `''` when there are none, and clearing it to `''` is how
   * the garment screen deletes it. Absent on an older server.
   */
  threadMatchingRequirements?: string;
  fabrics: GarmentFabricDTO[];
  /** The three approval fields are null together — reopening a style clears them. */
  approvedBy: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `POST /garments` and `POST /garments/:id/duplicate` add these to the garment. */
export interface CreatedGarmentDTO extends GarmentDTO {
  operationsCopied: number;
  sourceStyleNumber?: string;
}

export interface NextStyleNumberResponse {
  styleNumber: string;
}

// --- the calculation --------------------------------------------------------

export interface ThreadConsumer {
  operationId: string;
  sequence: number;
  operationName: string;
  /** Upper and lower loopers both report as LOOPER. */
  position: string;
  metres: number;
}

/** CR-GOTC-06 — the part of one thread's order metres that one body part sews. */
export interface BodyPartMetres {
  /** UPPERCASE. `''` = operations with no body part entered. */
  bodyPart: string;
  metresWithWastage: number;
}

export interface CalculationThread {
  /** `${threadId}|${colour}` — use as the React key; every thread/colour group is distinct. */
  key: string;
  threadId: string;
  brand: string;
  ticket: number;
  composition: string;
  /** CR-GOTC-03 R1 — the thread's Tex count. Null when none is set; absent on an older server. */
  tex?: number | null;
  /** From the operations — `''` groups the positions that have no colour yet. */
  colour: string;
  coneYieldM: number;
  metresPerGarment: number;
  metresOrder: number;
  metresWithWastage: number;
  rawCones: number;
  /** ceil(rawCones) with the 1e-9 guard — consumption alone. The client must not compute this. */
  consumptionCones: number;
  /**
   * Cones that must stand on the line at once — one per position slot, summed across every
   * operation. A cone feeds one position, so a double-needle machine running the same thread
   * on both needles needs two cones however little thread the job consumes.
   */
  threadingCones: number;
  /** What to buy: the greater of consumption and the threading requirement. */
  cones: number;
  consumers: ThreadConsumer[];
  /** CR-GOTC-06 — `metresWithWastage` split by body part. Absent on an older server. */
  bodyParts?: BodyPartMetres[];
}

export type MachineSetupMode = 'SAMPLE_ROOM' | 'PRODUCTION_LINE';

export interface MachineSetupItem {
  position: PositionName;
  threadId: string;
  brand: string;
  ticket: number;
  colour: string;
  /** Per machine: count × threadsPerPosition (sample room: only the cones this group ADDS). */
  cones: number;
}

export interface MachineSetupGroup {
  machineTypeId: string;
  machineTypeName: string;
  machineTypeCode: string;
  machineTypeColour: string;
  /** PRODUCTION_LINE: the single operation this row is; SAMPLE_ROOM: null. */
  operationId: string | null;
  operationSequences: number[];
  /** SAMPLE_ROOM: 1; PRODUCTION_LINE: the operation's machines. */
  machines: number;
  /** SAMPLE_ROOM only — a layout change from the previous setup on the same machine type. */
  rethread: boolean;
  items: MachineSetupItem[];
  /** Σ items.cones × machines. */
  cones: number;
}

export interface MachineSetupLine {
  key: string;
  threadId: string;
  brand: string;
  ticket: number;
  colour: string;
  cones: number;
}

/** CR-GOTC-04 R1 — the machines of one type standing in the sample room or on the line. */
export interface MachineAllocation {
  machineTypeId: string;
  machineTypeName: string;
  machineTypeCode: string;
  machineTypeColour: string;
  /** Every operation sewn on this machine type, in sequence order. */
  operationSequences: number[];
  /** SAMPLE_ROOM: 1. PRODUCTION_LINE: Σ the operations' machines — from the server. */
  machines: number;
}

export interface MachineSetup {
  mode: MachineSetupMode;
  groups: MachineSetupGroup[];
  lines: MachineSetupLine[];
  totalCones: number;
  /**
   * CR-GOTC-04 R1 — per machine type, in order of first use. Counts every operation with a
   * machine type, seam length or not. Absent on an older server.
   */
  allocation?: MachineAllocation[];
  totalMachines?: number;
}

export interface CalculationOperation {
  id: string;
  sequence: number;
  name: string;
  operationMetres: number;
  isComplete: boolean;
  threadSummary: string;
}

export interface IncompleteOperationRef {
  id: string;
  sequence: number;
  name: string;
  /** CR-GOTC-03 R2 — what is still missing. Absent on an older server. */
  completeness?: OperationCompleteness;
}

export interface CalculationDTO {
  quantity: number;
  wastagePercent: number;
  roundingMode: RoundingMode;
  /** CR-GOTC-04 R2 — the machines the threading floor counted. Absent on an older server. */
  setupMode?: MachineSetupMode;
  totalMetres: number;
  totalCones: number;
  threadCount: number;
  operationCount: number;
  machineChangeovers: number;
  machineTypesUsed: MachineTypeToken[];
  /**
   * CR-GOTC-03 R2 — true once there is anything to buy. It no longer waits for every operation
   * to be complete; `incompleteOperations` says what an order made now would leave out.
   */
  canCreateOrder: boolean;
  incompleteOperations: IncompleteOperationRef[];
  threads: CalculationThread[];
  operations: CalculationOperation[];
  /** R5 — pure cone-mounting figures, no metres. Absent on an older server. */
  machineSetup: { sampleRoom: MachineSetup; productionLine: MachineSetup };
}

// --- operations -------------------------------------------------------------

export interface OperationPositionDTO extends MachinePositionDTO {
  threadId: string | null;
  /** 1 (default) or 2 — allowed on every position except BOBBIN, which is always 1. */
  threadsPerPosition: 1 | 2;
  /** Effective colour: the override, else the operation's colour code. '' when neither is set. */
  colour: string;
  /** The position's own colour, or null when it uses the operation's colour code. */
  colourOverride: string | null;
  /** Now × threadsPerPosition. */
  metresPerGarment: number;
  /** count × threadsPerPosition — the cones this position needs mounted. */
  mountedCones: number;
}

export interface OperationCompleteness {
  noMachineType: boolean;
  positionsWithoutThread: number;
  positionsWithoutColour: number;
}

export interface OperationDTO {
  id: string;
  garmentId: string;
  sequence: number;
  name: string;
  machineTypeId: string | null;
  machineTypeName: string | null;
  machineTypeCode: string | null;
  machineTypeColour: string | null;
  seamLengthCm: number;
  notes: string;
  /** Trimmed + UPPERCASE; '' means not entered. One per operation, overridable per position. */
  colourCode: string;
  /** Integer 1–50, default 1 — PRODUCTION_LINE machine setup only. */
  machines: number;
  isComplete: boolean;
  completeness: OperationCompleteness;
  operationMetres: number;
  threadSummary: string;
  /**
   * The printed THREAD VARIETY cells — `LOOPER - 2 - SURFILOR 120 - WHITE` — one per position
   * slot, from the same formatter the cone order uses. An unassigned position reads "—".
   */
  threadCells: string[];
  /**
   * The distinct EFFECTIVE colours this operation pulls (uppercase), in position order,
   * assigned positions only. Empty until a thread is assigned.
   */
  threadCodes: string[];
  positions: OperationPositionDTO[];
  /**
   * CR-GOTC-02 R3 — the PLM section heading ("SLEEVE"). '' when there is none. Absent on an older
   * server. CR-GOTC-06 — this is the BODY PART of the thread summary; editable on the operation.
   */
  section?: string;
  /** CR-GOTC-02 R3 — the PLM spec as the PLM wrote it. Null unless imported from a PLM sheet. */
  plm?: OperationPlmDTO | null;
}

export type OperationPlmDTO = Record<PlmSpecField, string> & { criticalOperation: boolean };

// --- operations import (R2) --------------------------------------------------

/** Same five positions as `PositionName` — aliased for the import contract's own vocabulary. */
export type ImportPositionName = PositionName;

export type ImportMode = 'append' | 'replace';

/** One `Operations` sheet row, mapped from cell text. Every value is a string — the server decides everything. */
export interface ImportRowInput {
  /** Excel row number; the header is row 1, so the first data row is 2. */
  row: number;
  sequence: string;
  /** CR-GOTC-06 — the Body part column. `''` on a template saved before it. */
  section: string;
  name: string;
  machineType: string;
  seamLengthCm: string;
  colourCode: string;
  notes: string;
  positions: Partial<
    Record<ImportPositionName, { thread?: string; threads?: string; colour?: string }>
  >;
}

export interface ImportProblem {
  row: number;
  column: string;
  message: string;
}

export interface ImportReport {
  ok: boolean;
  problems: ImportProblem[];
  summary: { rows: number; complete: number; incomplete: number };
  /** 0 on a dry run or a failed import. */
  imported: number;
}

// --- PLM import (CR-GOTC-02 R3) ----------------------------------------------

/** One PLM sheet row, cells keyed by column. Every value is a string — the server decides. */
export interface PlmRowInput {
  /** The sheet's own row number. */
  row: number;
  cells: Partial<Record<PlmColumnKey, string>>;
}

export interface PlmImportSummary {
  rows: number;
  complete: number;
  incomplete: number;
  sections: number;
  skipped: number;
  withoutSeamLength: number;
}

export interface PlmSkippedRow {
  row: number;
  section: string;
  name: string;
  machineCode: string;
}

export interface PlmUnmatchedThread {
  text: string;
  rows: number[];
}

/** `problems` block the import; `warnings`, `skipped` and `unmatchedThreads` do not. */
export interface PlmImportReport {
  ok: boolean;
  problems: ImportProblem[];
  warnings: ImportProblem[];
  summary: PlmImportSummary;
  sections: string[];
  skipped: PlmSkippedRow[];
  unmatchedThreads: PlmUnmatchedThread[];
  imported: number;
}

// --- cone orders ------------------------------------------------------------

export interface OrderLineDTO {
  threadId: string;
  brand: string;
  ticket: number;
  composition: string;
  /** CR-GOTC-03 R1 — frozen with the order. Null when none was set; absent on an older server. */
  tex?: number | null;
  /** `''` when the positions had no colour yet (CR-GOTC-03 R2). */
  colour: string;
  coneYieldM: number;
  metresPerGarment: number;
  metresOrder: number;
  metresWithWastage: number;
  rawCones: number;
  /** Cones that must stand on the line at once — one per position slot. */
  threadingCones: number;
  cones: number;
  /** CR-GOTC-02 R2 — counted when production closed. Null until completed; absent on an older server. */
  remainingCones?: number | null;
  /**
   * CR-GOTC-06 — the line's metres per body part, frozen with the order. Empty on an order made
   * before it; absent on an older server. Cones stay on the line: they are bought per thread.
   */
  bodyParts?: BodyPartMetres[];
  /**
   * CR-GOTC-07 R2 — the body parts the purchase summary prints on the line, in breakdown order:
   * what the order recorded, with any gap filled from the style's operation breakdown. Empty when
   * neither knows; absent on an older server.
   */
  bodyPartNames?: string[];
}

export interface OrderRowDTO {
  sequence: number;
  name: string;
  machineName: string;
  /** CR-GOTC-04 R2 — the operation's machines when the order was made. Absent on an older server. */
  machines?: number;
  cells: string[];
}

export interface OrderListItem {
  id: string;
  code: string;
  garmentId: string;
  styleNumber: string;
  garmentName: string;
  buyer: string;
  quantity: number;
  wastagePercent: number;
  roundingMode: RoundingMode;
  /**
   * CR-GOTC-04 R2 — made for the sample room or the production line. Null on orders made before
   * it; absent on an older server.
   */
  setupMode?: MachineSetupMode | null;
  status: OrderStatus;
  totalMetres: number;
  totalCones: number;
  createdByName: string;
  createdAt: string;
  approvedByName: string | null;
  approvedAt: string | null;
  /** CR-GOTC-02 R2 — set together when production closes. */
  completedByName?: string | null;
  completedAt?: string | null;
  /**
   * CR-GOTC-03 R2 — operations not complete when the order was made. 0 = the order covers the
   * whole breakdown. Absent on an older server.
   */
  incompleteOperationCount?: number;
  note: string;
}

/** CR-GOTC-03 R2 — one operation the order was made without, frozen with it. */
export interface OrderIncompleteOperationDTO {
  sequence: number;
  name: string;
  completeness: OperationCompleteness;
}

export interface OrderDTO extends OrderListItem {
  lines: OrderLineDTO[];
  rows: OrderRowDTO[];
  /** The widest row — how many THREAD VARIETY columns the sheet prints. */
  maxCells: number;
  /** In sequence order; empty when the breakdown was complete. Absent on an older server. */
  incompleteOperations?: OrderIncompleteOperationDTO[];
  /** CR-GOTC-04 R3 — the style's thread matching requirements, frozen with the order. */
  threadMatchingRequirements?: string;
}

export type OrderStatusCounts = Record<'All' | OrderStatus, number>;

export interface OrderListResponse {
  items: OrderListItem[];
  total: number;
  page: number;
  limit: number;
  counts: OrderStatusCounts;
  totals: { cones: number; orders: number };
}

// --- thread stock (CR-GOTC-02 R2) --------------------------------------------

export interface ThreadStockOrderRef {
  orderId: string;
  code: string;
  styleNumber: string;
  garmentName: string;
  status: OrderStatus;
  orderedAt: string;
  cones: number;
  /** Null while this line is still in production — not counted yet. */
  remainingCones: number | null;
  /** cones − remainingCones, from the server. Null with it; absent on an older server. */
  usedCones?: number | null;
  completedAt: string | null;
}

/** Every cone bought of one (thread, colour), and how many were left when production closed. */
export interface ThreadStockRow {
  key: string;
  threadId: string;
  brand: string;
  ticket: number;
  composition: string;
  colour: string;
  coneYieldM: number;
  orderCount: number;
  conesOrdered: number;
  conesInProduction: number;
  conesUsed: number;
  conesAvailable: number;
  /** An upper bound — a part-used cone holds less than its yield. */
  metresAvailable: number;
  lastOrderedAt: string;
  orders: ThreadStockOrderRef[];
}

export interface ThreadStockTotals {
  threads: number;
  orders: number;
  conesOrdered: number;
  conesInProduction: number;
  conesUsed: number;
  conesAvailable: number;
}

export interface ThreadStockResponse extends Paginated<ThreadStockRow> {
  totals: ThreadStockTotals;
}

/** CR-GOTC-05 — the thread stock's other tabs: the same order lines, grouped another way. */
export const THREAD_STOCK_GROUPINGS = ['colour', 'style', 'order'] as const;
export type ThreadStockGrouping = (typeof THREAD_STOCK_GROUPINGS)[number];

/** One bought order line with its thread on it, so a mixed group can name and count each line. */
export interface ThreadStockLineDTO extends ThreadStockOrderRef {
  /** `${threadId}|${colour}` — the line's row on the By thread tab. */
  key: string;
  threadId: string;
  brand: string;
  ticket: number;
  composition: string;
  colour: string;
  coneYieldM: number;
}

export interface ThreadStockGroupDTO {
  /** The colour (`''` = none yet), the garment id, or the order id. */
  key: string;
  /** `WHITE` · `STY-4471` · `TCO-0154`. `''` for the no-colour group. */
  label: string;
  /** `''` · the garment name · `STY-4471 · Men's Crew Neck T-Shirt`. */
  detail: string;
  /** By order only. */
  status: OrderStatus | null;
  threadCount: number;
  orderCount: number;
  conesOrdered: number;
  conesInProduction: number;
  conesUsed: number;
  conesAvailable: number;
  metresAvailable: number;
  lastOrderedAt: string;
  /** Newest order first. */
  lines: ThreadStockLineDTO[];
}

export interface ThreadStockGroupResponse extends Paginated<ThreadStockGroupDTO> {
  by: ThreadStockGrouping;
  totals: ThreadStockTotals;
}

// --- garment thread summary (CR-GOTC-06) --------------------------------------

/** One thread variation of a style: a (thread, colour) pair, and the body parts it sews. */
export interface ThreadSummaryLineDTO {
  /** `${threadId}|${colour}`. */
  key: string;
  threadId: string;
  brand: string;
  ticket: number;
  composition: string;
  tex: number | null;
  /** `''` when the positions have no colour yet. */
  colour: string;
  metresWithWastage: number;
  /** Bought for the whole line — never split by body part. */
  cones: number;
  bodyParts: BodyPartMetres[];
}

/** Every thread one style uses, at its own order quantity and wastage. */
export interface ThreadSummaryItem {
  garmentId: string;
  styleNumber: string;
  garmentName: string;
  buyer: string;
  status: GarmentStatus;
  orderQuantity: number;
  wastagePercent: number;
  /** Distinct threads, colours and body parts. `lines.length` is the number of variations. */
  threadCount: number;
  colourCount: number;
  bodyPartCount: number;
  totalMetres: number;
  totalCones: number;
  operationCount: number;
  /** Operations still missing a machine type, a thread or a colour — the list may grow. */
  incompleteOperationCount: number;
  /** Operations with no seam length: their threads are listed, at 0 metres for that seam. */
  operationsWithoutSeamLength: number;
  /** Operations with a thread but no body part — the summary shows "—" for them. */
  operationsWithoutBodyPart: number;
  /**
   * CR-GOTC-07 R1 — the body parts `lines` sew, in the order the operation breakdown reaches
   * them, `''` last. The summary lists its rows in this order. Absent on an older server.
   */
  bodyPartOrder?: string[];
  lines: ThreadSummaryLineDTO[];
}

export type ThreadSummaryResponse = Paginated<ThreadSummaryItem>;

// --- errors -----------------------------------------------------------------

export const ERROR_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'IN_USE',
  'DUPLICATE',
  'INVALID_TRANSITION',
  'LAST_ADMIN',
  'ADMIN_PERMISSIONS_FIXED',
  'NOTHING_TO_ORDER',
  'INTERNAL'
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}
