/**
 * Understands what the customer typed, using only the rooms that are really in the plan.
 *
 * It never invents a room, a size or an operation. It either (a) produces the one instruction the server's
 * rule-based parser accepts, (b) asks a clarifying question with real choices, or (c) says plainly that the
 * request is outside what the planner can do. The server still parses the instruction again and previews it
 * in the planner, so this layer only decides what to ask and what to send.
 */

export interface RoomRef {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly level: number;
  readonly widthM: number;
  readonly depthM: number;
  readonly areaM2: number;
}

export interface NluContext {
  readonly rooms: readonly RoomRef[];
  readonly selectedRoomId: string | null;
}

/** A clickable choice. `send` is the complete message that is sent as if the customer had typed it. */
export interface ChatOption {
  readonly label: string;
  readonly send: string;
}

export type Interpretation =
  | { readonly kind: 'help' }
  | {
      readonly kind: 'clarify';
      readonly need: 'room' | 'operation' | 'amount' | 'side';
      readonly question: string;
      readonly options: readonly ChatOption[];
    }
  | {
      readonly kind: 'propose';
      readonly instruction: string;
      readonly roomId: string;
      readonly summary: string;
    }
  | {
      readonly kind: 'unsupported';
      readonly message: string;
      readonly options: readonly ChatOption[];
    };

type Axis = 'both' | 'width' | 'depth';
type Unit = '%' | 'm' | 'cm' | 'mm';

const GROW =
  /\b(bigger|larger|increase|expand|enlarge|grow|extend|wider|widen|longer|deeper|lengthen|deepen|spacious|roomier|roomy)\b/;
const SHRINK = /\b(smaller|reduce|decrease|shrink|narrower|narrow|shorter|shorten|cut|trim)\b/;
const WIDTH = /\b(width|wide|wider|widen|narrower|narrow)\b/;
const DEPTH = /\b(depth|deep|deeper|deepen|length|long|longer|lengthen|shorter|shorten|short)\b/;
const AMOUNT =
  /(\d+(?:\.\d+)?)\s*(%|percent|per cent|metres?|meters?|centimet(?:re|er)s?|millimet(?:re|er)s?|m|cm|mm)(?![a-z])/;
const TOWARD =
  /\b(?:toward|towards|to)\s+(?:the\s+)?((?:north|south|east|west)(?:[\s-]*(?:north|south|east|west))?)\b/;
const PRONOUN = /\b(it|this room|that room|this space|this one|the selected room|selected room)\b/;
const HELP =
  /^(help|hi|hello|hey|what can you do|what can i (ask|say|do)|how (does|do) (this|you)|options|capabilities)\b/;
const MOVE = /\bmove\b/;
/** Things a customer may ask for that the planner cannot do here: say so instead of guessing at a resize. */
const OUT_OF_SCOPE =
  /\b(add|build|install|remove|delete|demolish|rename|swap|merge|split|paint|colou?rs?|furnish|furniture|doors?|windows?|walls?|stairs?|staircase)\b/;

const clean = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[?!]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The spoken form of a room name, for the instruction sent to the server ("Bedroom 1" -> "bedroom 1"). */
const spoken = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A pattern that finds the room name in text, tolerating "bedroom1" / "bedroom-1" and refusing "bedroom 10" for "bedroom 1". */
function nameRegex(name: string): RegExp {
  const tokens = spoken(name).split(' ').filter(Boolean).map(escapeRe);
  return new RegExp(`(?<![a-z0-9])${tokens.join('[\\s-]*')}(?![a-z0-9])`);
}

/** "Living room" for livingRoom, "Bedroom" for Bedroom 2: the words a customer uses for a kind of room. */
function kindOf(room: RoomRef): string {
  const fromName = spoken(room.name)
    .replace(/\s*\d+$/, '')
    .trim();
  if (fromName) return fromName;
  return room.type.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
}

const sentence = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);
const metres = (value: number): string => `${value.toFixed(2)} m`;

export const describeRoom = (room: RoomRef): string =>
  `${room.name} (${room.widthM.toFixed(2)} × ${room.depthM.toFixed(2)} m)`;

/** What the assistant can really do, with examples that name rooms that exist in this plan. */
export function exampleOptions(ctx: NluContext): readonly ChatOption[] {
  const selected = ctx.rooms.find((r) => r.id === ctx.selectedRoomId);
  const pick = (type: RegExp): RoomRef | undefined =>
    ctx.rooms.find((r) => type.test(`${r.type} ${r.name}`.toLowerCase()));
  const out: ChatOption[] = [];
  const add = (label: string, send: string): void => {
    if (!out.some((o) => o.send === send)) out.push({ label, send });
  };
  if (selected) {
    add(`Make ${selected.name} bigger`, `Make ${selected.name} bigger`);
    add(`Widen ${selected.name} by 5%`, `Increase ${selected.name} width by 5%`);
    add(`Reduce ${selected.name} depth by 0.1 m`, `Reduce ${selected.name} depth by 0.1 metres`);
  }
  const living = pick(/living/);
  const kitchen = pick(/kitchen/);
  const bedroom = ctx.rooms.find((r) => /bedroom/i.test(`${r.type} ${r.name}`));
  if (living)
    add(`Make ${living.name} more spacious`, `Make the ${spoken(living.name)} more spacious`);
  if (kitchen) add(`Kitchen width +5%`, `Increase the ${spoken(kitchen.name)} width by 5%`);
  if (bedroom) add(`Make ${bedroom.name} bigger`, `Make ${bedroom.name} bigger`);
  return out.slice(0, 4);
}

/** Choices that make a vague request concrete for one room. */
function operationOptions(room: RoomRef): readonly ChatOption[] {
  const name = room.name;
  return [
    { label: 'About 10% more space', send: `Make ${name} bigger` },
    { label: 'Wider by 0.3 m', send: `Increase ${name} width by 0.3 m` },
    { label: 'Deeper by 0.3 m', send: `Increase ${name} depth by 0.3 m` },
    { label: 'About 10% smaller', send: `Make ${name} smaller` },
  ];
}

function amountOptions(room: RoomRef, axis: Axis, grow: boolean): readonly ChatOption[] {
  const verb = grow ? 'Increase' : 'Reduce';
  const side = axis === 'width' ? 'width' : 'depth';
  const base = `${verb} ${room.name} ${side} by`;
  return [
    { label: '5%', send: `${base} 5%` },
    { label: '10%', send: `${base} 10%` },
    { label: '0.1 m', send: `${base} 0.1 metres` },
    { label: '0.3 m', send: `${base} 0.3 metres` },
    { label: '0.5 m', send: `${base} 0.5 metres` },
  ];
}

function roomOptions(
  rooms: readonly RoomRef[],
  verbPhrase: (r: RoomRef) => string,
): readonly ChatOption[] {
  return rooms.map((r) => ({ label: r.name, send: verbPhrase(r) }));
}

interface RoomLookup {
  readonly room?: RoomRef;
  readonly ambiguous?: readonly RoomRef[];
  readonly unknownPhrase?: string;
  readonly usedSelection?: boolean;
}

function lookupRoom(text: string, ctx: NluContext): RoomLookup {
  const selected = ctx.rooms.find((r) => r.id === ctx.selectedRoomId);
  // 1. an exact room name, longest first so "bedroom 1" wins over "bedroom"
  const named = [...ctx.rooms]
    .sort((a, b) => b.name.length - a.name.length)
    .filter((r) => nameRegex(r.name).test(text));
  if (named.length >= 1) {
    const longest = named[0];
    if (longest && named.filter((r) => r.name.length === longest.name.length).length === 1)
      return { room: longest };
    return { ambiguous: named };
  }
  // 2. a kind of room ("bedroom"): one room of that kind is enough, several need a question
  const kinds = Array.from(new Set(ctx.rooms.map(kindOf)));
  for (const kind of kinds.sort((a, b) => b.length - a.length)) {
    if (
      !new RegExp(`(?<![a-z0-9])${escapeRe(kind).replace(/ /g, '[\\s-]*')}s?(?![a-z0-9])`).test(
        text,
      )
    )
      continue;
    const of = ctx.rooms.filter((r) => kindOf(r) === kind);
    return of.length === 1 && of[0] ? { room: of[0] } : { ambiguous: of };
  }
  // 3. "it" / "this room": the room selected on the plan
  if (PRONOUN.test(text) && selected) return { room: selected, usedSelection: true };
  if (PRONOUN.test(text)) return {};
  // 4. a noun phrase that is not a room of this plan ("the garage")
  const phrase =
    /\b(?:make|increase|reduce|decrease|shrink|enlarge|expand|grow|widen|narrow|extend|resize|cut|trim|deepen|lengthen|shorten)\s+(?:the\s+)?([a-z][a-z0-9 ]{1,30}?)(?:'s)?\s+(?:bigger|larger|smaller|wider|narrower|longer|shorter|deeper|more|width|depth|length|by)\b/.exec(
      text,
    );
  if (phrase?.[1]) return { unknownPhrase: phrase[1].trim() };
  // 5. nothing named at all: fall back to the selected room
  if (selected) return { room: selected, usedSelection: true };
  return {};
}

function readAmount(text: string, withoutRoom: string): { n: number; unit: Unit } | null {
  const m = AMOUNT.exec(withoutRoom) ?? AMOUNT.exec(text);
  if (!m?.[1] || !m[2]) return null;
  const raw = m[2];
  const unit: Unit = /^(%|percent|per cent)$/.test(raw)
    ? '%'
    : raw.startsWith('c')
      ? 'cm'
      : raw.startsWith('mil') || raw === 'mm'
        ? 'mm'
        : 'm';
  return { n: Number(m[1]), unit };
}

const unitText = (u: Unit): string => (u === '%' ? '%' : ` ${u}`);

/** Reads one customer message against the real plan and decides what to do next. */
export function interpret(rawText: string, ctx: NluContext): Interpretation {
  const text = clean(rawText);
  if (!text)
    return {
      kind: 'unsupported',
      message: 'Type a change for a room, for example the ones below.',
      options: exampleOptions(ctx),
    };
  if (HELP.test(text)) return { kind: 'help' };

  if (OUT_OF_SCOPE.test(text)) {
    return {
      kind: 'unsupported',
      message:
        'I can only resize a room or move it from here. I can’t add, remove or restyle rooms, doors, windows or walls — use the Edit the plan tools for those.',
      options: exampleOptions(ctx),
    };
  }

  const found = lookupRoom(text, ctx);
  const allRooms = ctx.rooms;
  const grow = GROW.test(text);
  const shrink = SHRINK.test(text);

  if (found.unknownPhrase) {
    return {
      kind: 'clarify',
      need: 'room',
      question: `I can't find a room called “${found.unknownPhrase}” in this plan. Which room did you mean?`,
      options: roomOptions(
        allRooms,
        (r) => `Make ${r.name} ${shrink && !grow ? 'smaller' : 'bigger'}`,
      ),
    };
  }

  // Moving a room is supported by the planner as a whole-metre-style move.
  if (MOVE.test(text)) {
    const move =
      /\bmove\s+(?:the\s+)?.*?\b(north|south|east|west|up|down|left|right)\b(?:\s+by\s+(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?))?/.exec(
        text,
      );
    if (found.ambiguous || !found.room)
      return roomQuestion(found, allRooms, (r) => `Move ${r.name}`);
    if (!move?.[1])
      return {
        kind: 'clarify',
        need: 'operation',
        question: `Which way should ${found.room.name} move?`,
        options: ['east', 'west', 'north', 'south'].map((d) => ({
          label: sentence(d),
          send: `Move ${found.room?.name} ${d} by 0.5 m`,
        })),
      };
    if (!move[2])
      return {
        kind: 'clarify',
        need: 'amount',
        question: `How far should ${found.room.name} move ${move[1]}?`,
        options: ['0.3', '0.5', '1'].map((n) => ({
          label: `${n} m`,
          send: `Move ${found.room?.name} ${move[1]} by ${n} m`,
        })),
      };
    return {
      kind: 'propose',
      instruction: `move the ${spoken(found.room.name)} ${move[1]} by ${move[2]} m`,
      roomId: found.room.id,
      summary: `Moving ${found.room.name} ${move[1]} by ${move[2]} m`,
    };
  }

  if (!grow && !shrink && !found.room && !found.ambiguous) {
    return {
      kind: 'unsupported',
      message:
        'I can resize a room (make it bigger or smaller, wider or deeper, by a percentage or a length) or move it. I can’t do other kinds of edits here yet.',
      options: exampleOptions(ctx),
    };
  }

  if (found.ambiguous || !found.room) {
    const verb = shrink && !grow ? 'smaller' : 'bigger';
    return roomQuestion(found, allRooms, (r) => `Make ${r.name} ${verb}`);
  }

  const room = found.room;
  if (!grow && !shrink) {
    return {
      kind: 'clarify',
      need: 'operation',
      question: `What should I change about ${describeRoom(room)}?`,
      options: operationOptions(room),
    };
  }

  // "bigger" wins when both appear ("make it bigger, not smaller" is rare); a pure shrink word shrinks.
  const isGrow =
    grow &&
    !(
      shrink && !/\b(bigger|larger|increase|expand|enlarge|wider|widen|longer|deeper)\b/.test(text)
    );
  const withoutRoom = text.replace(nameRegex(room.name), ' ');
  const axis: Axis = WIDTH.test(withoutRoom) ? 'width' : DEPTH.test(withoutRoom) ? 'depth' : 'both';
  const amount = readAmount(text, withoutRoom);
  const toward = TOWARD.exec(text)?.[1];
  const towardText = toward ? ` toward the ${toward.replace(/[\s-]+/g, ' ')}` : '';
  const nm = spoken(room.name);

  if (axis === 'both') {
    if (amount && amount.unit !== '%') {
      return {
        kind: 'clarify',
        need: 'side',
        question: `Should the ${amount.n} ${amount.unit} change apply to the width or the depth of ${describeRoom(room)}?`,
        options: [
          {
            label: 'Width',
            send: `${isGrow ? 'Increase' : 'Reduce'} ${room.name} width by ${amount.n} ${amount.unit}`,
          },
          {
            label: 'Depth',
            send: `${isGrow ? 'Increase' : 'Reduce'} ${room.name} depth by ${amount.n} ${amount.unit}`,
          },
        ],
      };
    }
    const spacious = /\b(spacious|roomier|roomy)\b/.test(text);
    const phrase = spacious && isGrow ? 'more spacious' : isGrow ? 'bigger' : 'smaller';
    const by = amount ? ` by ${amount.n}%` : '';
    return {
      kind: 'propose',
      instruction: `make ${nm} ${phrase}${by}${towardText}`,
      roomId: room.id,
      summary: `${sentence(phrase === 'smaller' ? 'shrinking' : 'enlarging')} ${room.name} by ${amount ? `${amount.n}% of its floor area` : 'about 10% of its floor area'}`,
    };
  }

  if (!amount) {
    return {
      kind: 'clarify',
      need: 'amount',
      question: `By how much should the ${axis} of ${describeRoom(room)} ${isGrow ? 'increase' : 'reduce'}?`,
      options: amountOptions(room, axis, isGrow),
    };
  }
  return {
    kind: 'propose',
    instruction: `${isGrow ? 'increase' : 'reduce'} the ${nm} ${axis} by ${amount.n}${unitText(amount.unit)}${towardText}`,
    roomId: room.id,
    summary: `${isGrow ? 'Increasing' : 'Reducing'} the ${axis} of ${room.name} by ${amount.n}${unitText(amount.unit)}`,
  };
}

function roomQuestion(
  found: RoomLookup,
  all: readonly RoomRef[],
  phrase: (r: RoomRef) => string,
): Interpretation {
  const list = found.ambiguous ?? all;
  const names = list.map((r) => r.name).join(', ');
  return {
    kind: 'clarify',
    need: 'room',
    question: found.ambiguous
      ? `That could mean ${names}. Which one?`
      : 'Which room do you mean? Click one on the plan or choose below.',
    options: roomOptions(list, phrase),
  };
}

export { metres as formatMetres };
