import { firstValueFrom } from 'rxjs';
import { ArtifactFile, ArtifactJob, V3Api } from './v3-api';
import { sanitizeSheet, sheetTitle } from './svg-sheet';

export async function revisionSheets(api: V3Api, projectId: string, job: ArtifactJob) {
  if (job.projectId !== projectId || !job.planId || job.state !== 'SUCCEEDED') {
    throw new Error('Drawing package does not belong to this project or is still processing.');
  }
  const revision = await firstValueFrom(api.revision(projectId, job.planId, job.revision));
  if (job.revision !== revision.revision || job.geometryHash !== revision.integrityHash) {
    throw new Error('Drawing package does not match the saved revision.');
  }
  return job.artifacts
    .filter(
      (file) =>
        file.kind === 'SVG' &&
        file.revision === revision.revision &&
        file.geometryHash === revision.integrityHash,
    )
    .sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));
}

export async function sanitizedDrawing(
  api: V3Api,
  file: ArtifactFile,
): Promise<{ blob: Blob; title: string } | null> {
  const received = await firstValueFrom(api.download(file.id));
  const document = sanitizeSheet(await received.text());
  return document
    ? {
        blob: new Blob([new XMLSerializer().serializeToString(document)], {
          type: 'image/svg+xml',
        }),
        title: sheetTitle(document) ?? file.fileName,
      }
    : null;
}
