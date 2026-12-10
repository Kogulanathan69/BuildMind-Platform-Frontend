import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../../core/api/app-error';
import { CustomerApi } from '../../customer-api';
import { ProjectFacts, productSections, projectSections } from './viva-narration';
import {
  VoiceSession,
  recordingProblem,
  speechChunks,
  speechLanguage,
  voiceFailure,
} from './voice-session';

const facts: ProjectFacts = {
  name: 'Test House',
  revision: 3,
  floors: 1,
  rooms: [
    { name: 'Bedroom 1', type: 'bedroom', widthM: 4, depthM: 3, netM2: 10.64 },
    { name: 'Bathroom 1', type: 'bathroom', widthM: 2, depthM: 2, netM2: 3.2 },
  ],
  grossM2: 20,
  netM2: 13.8,
  circulationM2: 0,
  landAreaM2: 250,
  landEstimated: true,
  surveyLinked: false,
  edgeRoles: [],
  envelopeStatus: null,
  buildableM2: null,
  maxFootprintM2: null,
  geometryValid: true,
  requirementsMatch: true,
  evidenceStatus: 'UNVERIFIED',
};

describe('presentation narration', () => {
  it('uses the project’s own numbers and never claims approval', () => {
    const all = projectSections(facts, 'detailed', 'en')
      .map((s) => s.text)
      .join(' ');
    expect(all).toContain('Test House');
    expect(all).toContain('revision 3');
    expect(all).toContain('250 square metres, an estimate');
    expect(all).toContain('Bedroom 1, 10.6 square metres');
    expect(all).toContain('not an approved or construction ready design');
    expect(all).not.toContain('buildable area'); // no envelope, so none is invented
  });

  it('makes the one-minute version shorter than the detailed one, in both languages', () => {
    for (const language of ['en', 'ta'] as const) {
      const quick = productSections('quick', language);
      const detailed = productSections('detailed', language);
      expect(quick.length).toBeLessThan(detailed.length);
      expect(projectSections(facts, 'quick', language).length).toBeGreaterThan(2);
    }
    expect(projectSections(facts, 'standard', 'ta')[0]!.text).toMatch(/[஀-௿]/);
  });
});

describe('voice helpers', () => {
  it('speaks Tamil script in Tamil whatever was chosen', () => {
    expect(speechLanguage('வணக்கம்', 'en')).toBe('ta');
    expect(speechLanguage('Vanakkam', 'tanglish')).toBe('tanglish');
    expect(speechLanguage('Hello', 'auto')).toBe('en');
  });

  it('cuts long text into pieces within the limit without losing words', () => {
    const text = 'One sentence here. '.repeat(20).trim();
    const chunks = speechChunks(text, 60);
    expect(chunks.every((c) => c.length <= 60)).toBe(true);
    expect(chunks.join(' ')).toBe(text);
  });

  it('names the real microphone and provider problems', () => {
    expect(recordingProblem({ name: 'NotAllowedError' })).toMatch(/permission was denied/);
    expect(recordingProblem({ name: 'NotFoundError' })).toMatch(/No microphone/);
    expect(voiceFailure(new AppError({ kind: 'server', message: 'x', status: 503 }))).toMatch(
      /not available/,
    );
  });

  it('never claims the AI voice when the provider fails', async () => {
    TestBed.configureTestingModule({
      providers: [
        VoiceSession,
        {
          provide: CustomerApi,
          useValue: {
            speech: vi.fn(() =>
              throwError(() => new AppError({ kind: 'server', message: 'x', status: 503 })),
            ),
            voiceStatus: () => of(null),
          },
        },
      ],
    });
    const voice = TestBed.inject(VoiceSession);
    await voice.speak('p', 'Hello there.');
    expect(voice.source()).not.toBe('ai');
    expect(voice.notice()).toMatch(/not available/);
  });
});
