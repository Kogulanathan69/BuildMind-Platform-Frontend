import { checkFile, formatNames } from '../../../shared/ui/file-drop/file-drop';
import { SURVEY_ACCEPT, SURVEY_MAX_BYTES, withKnownType } from './survey-formats';

const file = (name: string, type: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type });

describe('survey file formats', () => {
  it.each([
    ['plan.pdf', 'application/pdf'],
    ['plan.jpg', 'image/jpeg'],
    ['plan.png', 'image/png'],
    ['plan.tif', 'image/tiff'],
    ['plan.tiff', 'image/tiff'],
    ['plan.webp', 'image/webp'],
    ['PLAN.TIFF', ''],
    ['plan.webp', ''],
  ])('accepts %s (%s)', (name, type) => {
    expect(checkFile(file(name, type), SURVEY_ACCEPT, SURVEY_MAX_BYTES)).toBeNull();
  });

  it.each([
    ['plan.gif', 'image/gif'],
    ['plan.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['plan.heic', 'image/heic'],
    ['plan.svg', 'image/svg+xml'],
  ])('refuses %s', (name, type) => {
    expect(checkFile(file(name, type), SURVEY_ACCEPT, SURVEY_MAX_BYTES)?.reason).toBe('type');
  });

  it('refuses a file over 6 MB', () => {
    expect(
      checkFile(
        file('big.tif', 'image/tiff', SURVEY_MAX_BYTES + 1),
        SURVEY_ACCEPT,
        SURVEY_MAX_BYTES,
      )?.reason,
    ).toBe('size');
  });

  it('gives a typeless TIFF or WebP the media type the server expects', () => {
    expect(withKnownType(file('a.tif', '')).type).toBe('image/tiff');
    expect(withKnownType(file('a.TIFF', '')).type).toBe('image/tiff');
    expect(withKnownType(file('a.webp', '')).type).toBe('image/webp');
    expect(withKnownType(file('a.webp', '')).name).toBe('a.webp');
  });

  it('leaves a file that already has a type, or an unknown extension, exactly as it is', () => {
    const typed = file('a.tif', 'image/tiff');
    expect(withKnownType(typed)).toBe(typed);
    const odd = file('a.xyz', '');
    expect(withKnownType(odd)).toBe(odd);
  });
});

describe('accepted format names', () => {
  it('lists each survey format once', () => {
    expect(formatNames(SURVEY_ACCEPT)).toEqual(['PDF', 'JPEG', 'PNG', 'TIFF', 'WEBP']);
  });
});
