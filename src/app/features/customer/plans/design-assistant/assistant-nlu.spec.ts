import { NluContext, RoomRef, interpret } from './assistant-nlu';

const room = (id: string, name: string, type: string, w: number, d: number): RoomRef => ({
  id,
  name,
  type,
  level: 0,
  widthM: w,
  depthM: d,
  areaM2: w * d,
});

// The rooms of a real generated plan: three bedrooms and three bathrooms make "bedroom" ambiguous.
const rooms = [
  room('hall', 'Hallway', 'hallway', 13.6, 1.2),
  room('b1', 'Bedroom 1', 'bedroom', 3.6, 3.9),
  room('b2', 'Bedroom 2', 'bedroom', 3, 3.9),
  room('b3', 'Bedroom 3', 'bedroom', 3, 3.9),
  room('ba1', 'Bathroom 1', 'bathroom', 2, 2.4),
  room('ba2', 'Bathroom 2', 'bathroom', 2, 2.4),
  room('liv', 'Living room', 'livingRoom', 6.3, 4.8),
  room('kit', 'Kitchen', 'kitchen', 2.5, 4.8),
];
const ctx = (selectedRoomId: string | null = null): NluContext => ({ rooms, selectedRoomId });

describe('design assistant understanding', () => {
  it('turns "Make Bedroom 1 bigger" into the instruction for that exact room', () => {
    expect(interpret('Make Bedroom 1 bigger', ctx())).toMatchObject({
      kind: 'propose',
      instruction: 'make bedroom 1 bigger',
      roomId: 'b1',
    });
  });

  it('reads a percentage change of one dimension', () => {
    expect(interpret('Increase the kitchen width by 5%', ctx())).toMatchObject({
      kind: 'propose',
      instruction: 'increase the kitchen width by 5%',
      roomId: 'kit',
    });
  });

  it('reads a length change in metres', () => {
    expect(interpret('Reduce Bathroom 2 depth by 0.1 metres', ctx())).toMatchObject({
      kind: 'propose',
      instruction: 'reduce the bathroom 2 depth by 0.1 m',
      roomId: 'ba2',
    });
  });

  it('treats "more spacious" as a request to enlarge, not as a number it made up', () => {
    const result = interpret('Make the living room more spacious', ctx());
    expect(result).toMatchObject({ kind: 'propose', roomId: 'liv' });
    expect(result.kind === 'propose' && result.instruction).toBe('make living room more spacious');
  });

  it('passes a stated direction on', () => {
    const result = interpret('make the kitchen wider by 0.3 m toward the west', ctx());
    expect(result.kind === 'propose' && result.instruction).toBe(
      'increase the kitchen width by 0.3 m toward the west',
    );
  });

  it('does not keep the room number out of the amount ("Bedroom 2 width by 5%")', () => {
    const result = interpret('increase bedroom 2 width by 5%', ctx());
    expect(result.kind === 'propose' && result.instruction).toBe(
      'increase the bedroom 2 width by 5%',
    );
  });

  describe('asks instead of guessing', () => {
    it('asks which bedroom when the type matches several rooms, offering the real ones', () => {
      const result = interpret('make the bedroom bigger', ctx());
      expect(result.kind).toBe('clarify');
      if (result.kind !== 'clarify') return;
      expect(result.need).toBe('room');
      expect(result.options.map((o) => o.label)).toEqual(['Bedroom 1', 'Bedroom 2', 'Bedroom 3']);
      // choosing one sends a complete request that then resolves to a proposal
      const chosen = result.options[1];
      expect(interpret(chosen?.send ?? '', ctx())).toMatchObject({ kind: 'propose', roomId: 'b2' });
    });

    it('asks which room when none is named and none is selected', () => {
      const result = interpret('make it bigger', ctx());
      expect(result).toMatchObject({ kind: 'clarify', need: 'room' });
    });

    it('uses the selected room for "it" and "this room"', () => {
      expect(interpret('make it bigger', ctx('kit'))).toMatchObject({
        kind: 'propose',
        roomId: 'kit',
      });
      expect(interpret('make this room smaller', ctx('b3'))).toMatchObject({
        kind: 'propose',
        roomId: 'b3',
      });
    });

    it('does not apply a request about a room that is not in the plan to the selected room', () => {
      const result = interpret('make the garage bigger', ctx('kit'));
      expect(result).toMatchObject({ kind: 'clarify', need: 'room' });
      expect(result.kind === 'clarify' && result.question).toContain('garage');
    });

    it('asks what to change when only a room is named', () => {
      const result = interpret('change Bedroom 1', ctx());
      expect(result).toMatchObject({ kind: 'clarify', need: 'operation' });
      expect(result.kind === 'clarify' && result.question).toContain('3.60 × 3.90 m');
    });

    it('asks how much when a dimension is named without an amount', () => {
      const result = interpret('widen the kitchen', ctx());
      expect(result).toMatchObject({ kind: 'clarify', need: 'amount' });
      if (result.kind !== 'clarify') return;
      expect(result.options.map((o) => o.label)).toContain('0.3 m');
      expect(interpret(result.options[0]?.send ?? '', ctx())).toMatchObject({ kind: 'propose' });
    });

    it('asks which side when a length is given without width or depth', () => {
      const result = interpret('make bedroom 1 bigger by 0.5 m', ctx());
      expect(result).toMatchObject({ kind: 'clarify', need: 'side' });
    });
  });

  it('does not advertise operations it cannot do', () => {
    const result = interpret('add a swimming pool next to the kitchen', ctx());
    expect(result.kind).toBe('unsupported');
  });

  it('answers a help request with the capability summary', () => {
    expect(interpret('what can you do?', ctx())).toEqual({ kind: 'help' });
  });

  it('suggests examples that use rooms of this plan', () => {
    const result = interpret('hmm', ctx());
    expect(result.kind).toBe('unsupported');
    if (result.kind !== 'unsupported') return;
    const text = result.options.map((o) => o.send).join(' ');
    expect(text).toMatch(/living room|kitchen|Bedroom 1/);
    expect(text).not.toMatch(/garage|swimming/);
  });

  it('understands moving a room', () => {
    expect(interpret('move the kitchen east by 0.5 m', ctx())).toMatchObject({
      kind: 'propose',
      instruction: 'move the kitchen east by 0.5 m',
    });
    expect(interpret('move the kitchen east', ctx())).toMatchObject({
      kind: 'clarify',
      need: 'amount',
    });
  });
});
