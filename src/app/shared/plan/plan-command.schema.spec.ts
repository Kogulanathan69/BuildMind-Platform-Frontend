import { COMMAND_TYPES, validateEditRequest, validatePayload } from './plan-command.schema';
import fixtures from './plan-command-fixtures.json';

interface Fixture {
  readonly name: string;
  readonly valid: boolean;
  readonly request: Record<string, unknown> & { command: Record<string, unknown> };
}

const cases = fixtures as unknown as Fixture[];
const issuesOf = (value: unknown): string =>
  JSON.stringify((validateEditRequest(value) as { issues?: unknown }).issues ?? []);

/**
 * The same JSON fixtures are checked against the backend's Pydantic models by
 * tools/check-plan-command-parity.py. Here they are checked against the client-side contract.
 */
describe('plan edit command contract (shared fixtures)', () => {
  it('has a fixture for every command type, valid and invalid', () => {
    for (const type of COMMAND_TYPES) {
      const own = cases.filter((c) => c.request.command['commandType'] === type);
      expect(
        own.some((c) => c.valid),
        `${type} valid`,
      ).toBe(true);
      expect(
        own.some((c) => !c.valid),
        `${type} invalid`,
      ).toBe(true);
    }
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const result = validateEditRequest(c.request);
    expect(result.valid, issuesOf(c.request)).toBe(c.valid);
  });
});

describe('plan edit command contract (rules the shared fixtures cannot express)', () => {
  const base = cases.find((c) => c.name === 'addRoom minimal')!.request;
  const move = cases.find((c) => c.name === 'moveRoom')!.request;
  const clone = <T>(v: T): T => structuredClone(v);

  it('rejects the empty GUID as .NET does', () => {
    const r = clone(move);
    r.command['targetId'] = '00000000-0000-0000-0000-000000000000';
    expect(validateEditRequest(r).valid).toBe(false);
  });

  it('rejects a degenerate wall (a zero-length wall) as .NET does', () => {
    const r = clone(base);
    const payload = r.command['payload'] as { walls: { start: object; end: object }[] };
    payload.walls[0]!.end = { ...payload.walls[0]!.start };
    expect(validateEditRequest(r).valid).toBe(false);
  });

  it('rejects an addRoom whose room references a wall that was not supplied', () => {
    const r = clone(base);
    const payload = r.command['payload'] as { room: { wallIds: string[] } };
    payload.room.wallIds[0] = '99999999-9999-4999-8999-999999999999';
    const result = validateEditRequest(r);
    expect(result.valid).toBe(false);
    expect(issuesOf(r)).toContain('not supplied');
  });

  it('rejects numbers that are not finite', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(validatePayload('moveRoom', { deltaX: bad, deltaY: 0 }).valid).toBe(false);
      expect(validatePayload('resizeRoom', { scaleX: bad, scaleY: 1 }).valid).toBe(false);
      expect(validatePayload('moveOpening', { offset: bad }).valid).toBe(false);
    }
  });

  it('accepts a command for any floor GUID version, like Pydantic and .NET', () => {
    const r = clone(move);
    r.command['floorId'] = 'aaaaaaaa-aaaa-1aaa-8aaa-aaaaaaaaaaaa';
    expect(validateEditRequest(r).valid).toBe(true);
  });

  it('reports every problem with a path, so the UI can say what is wrong', () => {
    const r = clone(move);
    r['schemaVersion'] = '9';
    (r.command['payload'] as Record<string, unknown>)['deltaX'] = 'x';
    delete r.command['targetId'];
    const result = validateEditRequest(r);
    expect(result.valid).toBe(false);
    const paths = (result as unknown as { issues: { path: string }[] }).issues.map((i) => i.path);
    expect(paths).toEqual(
      expect.arrayContaining(['schemaVersion', 'command.payload.deltaX', 'command.targetId']),
    );
  });
});
