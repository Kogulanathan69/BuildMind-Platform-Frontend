/**
 * The survey file types develop accepts (`SurveyUploadValidator`: PDF, JPEG, PNG, TIFF and WebP, up to
 * 6 MB, checked again by the server against the file's signature).
 */
export const SURVEY_MAX_BYTES = 6 * 1024 * 1024;

export const SURVEY_ACCEPT: readonly string[] = [
  '.pdf',
  'image/jpeg',
  'image/png',
  'image/tiff',
  '.tif',
  '.tiff',
  'image/webp',
  '.webp',
];

export const SURVEY_FORMATS_TEXT = 'PDF, JPEG, PNG, TIFF or WebP';

const TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
};

/**
 * Some systems give a TIFF or WebP file no media type. The server needs one, so it is set from the
 * file's extension. A file that already has a type, or an unknown extension, is left exactly as it is.
 */
export function withKnownType(file: File): File {
  if (file.type) return file;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const type = TYPE_BY_EXTENSION[extension];
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}
