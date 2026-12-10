/**
 * The design methods come from the requirement catalogue (develop: `designMethods`, a server policy).
 * Only methods the catalogue offers are shown; nothing is invented. Known values get plain wording.
 */
export interface MethodWording {
  readonly label: string;
  readonly help: string;
}

const KNOWN: Readonly<Record<string, MethodWording>> = {
  AI_GENERATED: {
    label: 'AI-assisted layouts',
    help: 'The planner proposes up to three different layouts from your land and requirements. You choose one and refine it.',
  },
  MANUAL: {
    label: 'I will draw it myself',
    help: 'You place the rooms yourself, then the planner checks the result against your land and requirements.',
  },
};

const humanise = (value: string): string => {
  const text = value.toLowerCase().replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function methodWording(value: string): MethodWording {
  return (
    KNOWN[value] ?? {
      label: humanise(value),
      help: 'Offered by the current requirement catalogue.',
    }
  );
}

/** A method that starts from a blank drawing instead of generated alternatives. */
export const isManualMethod = (value: string | null | undefined): boolean =>
  !!value && value.toUpperCase().startsWith('MANUAL');
