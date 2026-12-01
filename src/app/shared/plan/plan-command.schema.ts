import * as z from 'zod/mini';

/**
 * Client-side contract for plan edit commands. It mirrors, rule for rule, the two strict validators
 * on BuildMind-Platform develop (cd99aef):
 *   python-services/app/plan_editor/schemas/commands.py and geometry.py (Pydantic, extra="forbid")
 *   src/BuildMind.Application/Features/PlanEditor/Contracts/PlanEditPayloadValidator.cs
 * A command that fails here is never sent. Passing here is not approval: the server still previews,
 * validates and may refuse the edit, and nothing is applied without an explicit action.
 */

export const DRAFT_SCHEMA_VERSION = '0.1-draft';

export const COMMAND_TYPES = [
  'addRoom',
  'removeRoom',
  'moveRoom',
  'resizeRoom',
  'updateWall',
  'addOpening',
  'moveOpening',
  'removeOpening',
] as const;
export type CommandType = (typeof COMMAND_TYPES)[number];

/** Commands that need no target (they create something on a floor). */
const NO_TARGET: readonly CommandType[] = ['addRoom', 'addOpening'];

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

/** A GUID as .NET and Pydantic accept it (any version), but never the empty GUID. */
const uuid = z.string().check(
  z.regex(UUID_RE, 'must be a UUID'),
  z.refine((v) => v !== EMPTY_GUID, 'cannot be empty'),
);

const finite = z.number();
const positive = z.number().check(z.gt(0));
const nonNegative = z.number().check(z.gte(0));

const point = z.strictObject({ x: finite, y: finite });

const room = z
  .strictObject({
    id: uuid,
    name: z.string().check(z.minLength(1), z.maxLength(200)),
    type: z.string().check(z.minLength(1), z.maxLength(100)),
    polygon: z.array(point).check(z.minLength(4), z.maxLength(10_000)),
    wallIds: z.array(uuid).check(z.minLength(3), z.maxLength(10_000)),
  })
  .check(
    z.refine((r) => {
      const first = r.polygon[0];
      const last = r.polygon[r.polygon.length - 1];
      return !!first && !!last && first.x === last.x && first.y === last.y;
    }, 'room polygon must be a closed ring'),
  );

const wall = z
  .strictObject({ id: uuid, start: point, end: point, thickness: positive })
  .check(
    z.refine(
      (w) => !(w.start.x === w.end.x && w.start.y === w.end.y),
      'a wall cannot be degenerate',
    ),
  );

const opening = z.strictObject({
  id: uuid,
  type: z.enum(['door', 'window']),
  wallId: uuid,
  offset: nonNegative,
  width: positive,
});

const neighborPolicy = z.enum(['reject', 'adjustAdjacent']);

const payloads = {
  addRoom: z.strictObject({
    room,
    walls: z.array(wall).check(z.minLength(3), z.maxLength(10_000)),
    openings: z.optional(z.array(opening).check(z.maxLength(10_000))),
  }),
  removeRoom: z.strictObject({ removeOrphanOpenings: z.optional(z.boolean()) }),
  moveRoom: z.strictObject({
    deltaX: finite,
    deltaY: finite,
    neighborPolicy: z.optional(neighborPolicy),
  }),
  resizeRoom: z.strictObject({
    scaleX: positive,
    scaleY: positive,
    anchorX: z.optional(z.nullable(finite)),
    anchorY: z.optional(z.nullable(finite)),
    neighborPolicy: z.optional(neighborPolicy),
  }),
  updateWall: z
    .strictObject({
      startX: z.optional(z.nullable(finite)),
      startY: z.optional(z.nullable(finite)),
      endX: z.optional(z.nullable(finite)),
      endY: z.optional(z.nullable(finite)),
      thickness: z.optional(z.nullable(positive)),
    })
    .check(
      z.refine(
        (p) =>
          [p.startX, p.startY, p.endX, p.endY, p.thickness].some(
            (v) => v !== undefined && v !== null,
          ),
        'at least one wall property must be supplied',
      ),
    ),
  addOpening: z.strictObject({ opening }),
  moveOpening: z.strictObject({ offset: nonNegative }),
  removeOpening: z.strictObject({}),
} as const satisfies Record<CommandType, z.ZodMiniType>;

const envelope = z.strictObject({
  commandId: uuid,
  commandType: z.enum(COMMAND_TYPES),
  floorId: uuid,
  targetId: z.optional(z.nullable(uuid)),
  payload: z.record(z.string(), z.unknown()),
});

const request = z.strictObject({
  schemaVersion: z.string(),
  projectId: uuid,
  planId: uuid,
  baseRevisionId: uuid,
  command: envelope,
});

export interface ContractIssue {
  readonly path: string;
  readonly message: string;
}

export type ContractResult =
  { readonly valid: true } | { readonly valid: false; readonly issues: readonly ContractIssue[] };

const toIssues = (error: z.core.$ZodError): ContractIssue[] =>
  error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));

/** Validates a payload for one command type, exactly as the server contract does. */
export function validatePayload(commandType: CommandType, payload: unknown): ContractResult {
  const result = z.safeParse(payloads[commandType], payload);
  return result.success ? { valid: true } : { valid: false, issues: toIssues(result.error) };
}

/**
 * Validates a whole edit request: strict envelope, supported schema version, the payload for the
 * command type, a target for every command except addRoom and addOpening, and (for addRoom) that the
 * room only references walls that were supplied.
 */
export function validateEditRequest(value: unknown): ContractResult {
  const parsed = z.safeParse(request, value);
  if (!parsed.success) return { valid: false, issues: toIssues(parsed.error) };
  const issues: ContractIssue[] = [];
  const { schemaVersion, command } = parsed.data;
  if (schemaVersion !== DRAFT_SCHEMA_VERSION)
    issues.push({ path: 'schemaVersion', message: `unsupported schema version: ${schemaVersion}` });

  const payload = validatePayload(command.commandType, command.payload);
  if (!payload.valid)
    issues.push(...payload.issues.map((i) => ({ ...i, path: `command.payload.${i.path}` })));

  if (!NO_TARGET.includes(command.commandType) && !command.targetId)
    issues.push({
      path: 'command.targetId',
      message: `targetId is required for ${command.commandType}`,
    });

  if (command.commandType === 'addRoom' && payload.valid) {
    const p = command.payload as z.infer<(typeof payloads)['addRoom']>;
    const supplied = new Set(p.walls.map((w) => w.id));
    for (const id of p.room.wallIds)
      if (!supplied.has(id))
        issues.push({
          path: 'command.payload.room.wallIds',
          message: `the room references a wall that was not supplied: ${id}`,
        });
  }
  return issues.length ? { valid: false, issues } : { valid: true };
}

export type PlanEditPayloads = { [K in CommandType]: z.infer<(typeof payloads)[K]> };

export interface PlanEditCommand<T extends CommandType = CommandType> {
  readonly commandId: string;
  readonly commandType: T;
  readonly floorId: string;
  readonly targetId?: string;
  readonly payload: PlanEditPayloads[T];
}

export interface PlanEditRequest {
  readonly schemaVersion: string;
  readonly projectId: string;
  readonly planId: string;
  readonly baseRevisionId: string;
  readonly command: PlanEditCommand;
}
