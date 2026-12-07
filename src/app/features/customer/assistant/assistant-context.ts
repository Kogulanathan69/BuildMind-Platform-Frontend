/**
 * What the assistant knows about the screen the customer is on: a short local guide written by
 * BuildMind (not AI) and questions to suggest. Only the route is used; no project data is read.
 */
export interface AssistantContext {
  readonly key: string;
  readonly screen: string;
  readonly guide: string;
  readonly suggestions: readonly string[];
}

const GENERAL = [
  'How does BuildMind work?',
  'What can the BuildMind assistant help me with?',
] as const;

const CONTEXTS: readonly (AssistantContext & { match: RegExp })[] = [
  {
    key: 'land',
    match: /^\/app\/projects\/[^/]+\/land/,
    screen: 'Land workspace',
    guide:
      'Three tasks: locate your property (search, then place the pin yourself), define the boundary (survey plan, rectangle measurements, drawing on the map, or advanced corner coordinates in metres), then validate and confirm. A search result is never saved as your location, and satellite drawing is an approximate planning boundary, not a survey.',
    suggestions: [
      'How do I confirm land in BuildMind?',
      'What is the minimum road frontage or building line rule?',
      'What does perch mean for land area?',
    ],
  },
  {
    key: 'survey',
    match: /^\/app\/projects\/[^/]+\/survey/,
    screen: 'Survey plan',
    guide:
      'Upload your survey plan as PDF or image. BuildMind extracts what it can for you to review; it never invents boundary coordinates from text or area alone. Reviewed measurements can then become your land boundary.',
    suggestions: [
      'Which survey upload formats does BuildMind support?',
      'What is a survey plan used for in BuildMind?',
    ],
  },
  {
    key: 'requirements',
    match: /^\/app\/projects\/[^/]+\/requirements/,
    screen: 'Home requirements',
    guide:
      'Choose the number of floors, the rooms you need and any extra spaces. The limits come from the BuildMind catalogue and are checked again when you save. Saved requirements are used to generate floor plan options.',
    suggestions: [
      'What is the minimum room size in Sri Lanka?',
      'How do requirements affect plan generation?',
    ],
  },
  {
    key: 'generation',
    match: /^\/app\/projects\/[^/]+\/generation/,
    screen: 'AI layout generation',
    guide:
      'Generation uses your confirmed land and saved requirements to create layout options you can compare. It only starts when you press the button: nothing is generated automatically. Then select the option you want to refine.',
    suggestions: [
      'How does BuildMind generate floor plan alternatives?',
      'What is the maximum plot coverage rule?',
    ],
  },
  {
    key: 'plan',
    match: /^\/app\/projects\/[^/]+\/(plans|manual-plan)/,
    screen: 'Floor plan design studio',
    guide:
      'Select a room, wall, door or window to see its properties, then drag it or use the forms. Every change is checked first; nothing is saved until you apply it. AI edit proposals are previews you accept or reject. This is a concept plan, not an approved drawing.',
    suggestions: [
      'How does AI edit work in BuildMind?',
      'What is the minimum ceiling height for a residential room?',
    ],
  },
  {
    key: 'regulations',
    match: /^\/app\/projects\/[^/]+\/regulations/,
    screen: 'Regulation evidence',
    guide:
      'This page shows the sources behind each planning check. Evidence excerpts are for preliminary reference only; they are not a legal verification, a compliance decision or a council approval.',
    suggestions: [
      'What are the UDA setback rules for residential buildings?',
      'What is preliminary planning clearance?',
    ],
  },
  {
    key: 'reports',
    match: /^\/app\/projects\/[^/]+\/reports/,
    screen: 'Reports',
    guide:
      'Reports are created from your confirmed design. They summarise the plan and its evidence for you to keep or share. They are preliminary and do not replace an architect or the local authority.',
    suggestions: [
      'How do I download a PDF report?',
      'What does a BuildMind preliminary report include?',
    ],
  },
  {
    key: 'review',
    match: /^\/app\/projects\/[^/]+\/review/,
    screen: 'Architect review',
    guide:
      'Optional: ask a registered architect to review your report. You can follow the request and its conversation here. Architect review is professional guidance, not an approval by the authority.',
    suggestions: [
      'How do architect review requests work?',
      'What does an architect check in my plan?',
    ],
  },
  {
    key: 'completion',
    match: /^\/app\/projects\/[^/]+\/completion/,
    screen: 'Project summary',
    guide:
      'This page brings your project together: the confirmed floor plan, key project facts and the status of each deliverable. Open a deliverable to finish or review it. The package is preliminary planning output, not certified construction drawings or council approval.',
    suggestions: [
      'What does a BuildMind preliminary report include?',
      'How do architect review requests work?',
    ],
  },
  {
    key: 'gallery',
    match: /^\/app\/projects\/[^/]+\/gallery/,
    screen: 'Project gallery',
    guide:
      'Browse your project drawings and the illustrative references, using the filters to switch between them. Reference images are design mood studies, not generated from your floor plan. Drawings are preliminary and are not approved building drawings.',
    suggestions: [
      'How do I download a PDF report?',
      'What does a BuildMind preliminary report include?',
    ],
  },
  {
    key: 'project',
    match: /^\/app\/projects\/[^/]+$/,
    screen: 'Project planning studio',
    guide:
      'The journey shows nine stages from creating the project to the optional architect review. The gold step is your next one; steps with a lock wait for an earlier step. Use the recommended next step to continue.',
    suggestions: ['What should I do after confirming my land?', ...GENERAL],
  },
  {
    key: 'start',
    match: /^\/app\/start/,
    screen: 'Create project',
    guide:
      'Give your new home project a name. Next you locate your land on the map and define its boundary. BuildMind currently plans new residential homes only.',
    suggestions: [...GENERAL],
  },
  {
    key: 'projects',
    match: /^\/app\/projects$/,
    screen: 'My projects',
    guide:
      'Each card shows the project’s next step. Archive, restore and transfer are in the settings menu on each card.',
    suggestions: [...GENERAL],
  },
  {
    key: 'profile',
    match: /^\/app\/(profile|plans|notifications)/,
    screen: 'Account',
    guide:
      'Update your profile and password here. Plans and credits show what your account can use. The assistant never sees your account details.',
    suggestions: ['How does a BuildMind subscription work?', ...GENERAL],
  },
];

const DASHBOARD: AssistantContext = {
  key: 'dashboard',
  screen: 'Overview',
  guide:
    'Your overview lists active projects and the next step for each. Start a new home project, or continue where you left off.',
  suggestions: [...GENERAL, 'What are the setback rules in Colombo?'],
};

export function assistantContextFor(url: string): AssistantContext {
  const path = url.split(/[?#]/)[0] ?? url;
  const found = CONTEXTS.find((c) => c.match.test(path));
  if (!found) return DASHBOARD;
  return {
    key: found.key,
    screen: found.screen,
    guide: found.guide,
    suggestions: found.suggestions,
  };
}

/** Planning-area labels exactly as the approved corpus names them. */
const CORPUS_AREAS: readonly { readonly match: RegExp; readonly label: string }[] = [
  { match: /colombo/i, label: 'Colombo Municipal Council planning area' },
  { match: /maharagama/i, label: 'Maharagama Urban Council planning area' },
];

/**
 * The planning area for regulation questions, taken from the saved land location of the project the
 * customer has open. A place the corpus covers maps to its exact label; any other place is passed as
 * typed so the server answers that the approved documents do not cover it. Nothing is guessed.
 */
export function projectPlanningArea(localityName: string | null | undefined): string | null {
  const name = (localityName ?? '').trim();
  if (!name) return null;
  return CORPUS_AREAS.find((a) => a.match.test(name))?.label ?? name.slice(0, 200);
}

/** The project id in a customer project URL, or null on any other screen. */
export function projectIdOf(url: string): string | null {
  return /^\/app\/projects\/([0-9a-f-]{36})(?:[/?#]|$)/i.exec(url)?.[1] ?? null;
}
