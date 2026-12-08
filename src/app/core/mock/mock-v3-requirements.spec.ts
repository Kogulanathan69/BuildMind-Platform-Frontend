import { HttpRequest, HttpResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { handleMock, resetMockState } from './mock-backend';
import './mock-customer-planning';
import './mock-v3';

describe('mock V3 requirements history', () => {
  beforeEach(() => resetMockState());

  async function request(project: string, body?: object): Promise<unknown> {
    const url = '/api/v1/v3/projects/' + project + '/requirements';
    const req = body ? new HttpRequest('PUT', url, body) : new HttpRequest('GET', url);
    const event = await firstValueFrom(handleMock(req, null)!);
    return (event as HttpResponse<unknown>).body;
  }

  it('serves the demo architect directory and an empty report-sharing history', async () => {
    const get = async (url: string) =>
      (
        (await firstValueFrom(
          handleMock(new HttpRequest('GET', url), null)!,
        )) as HttpResponse<unknown>
      ).body;
    expect(await get('/api/v1/architects')).toMatchObject({
      architects: [{ displayName: 'Demo Architect' }],
    });
    expect(await get('/api/v1/projects/p/architect-requests')).toEqual({ requests: [] });
  });

  it('gives the confirmed demo parcel the boundary roles that generation requires', async () => {
    const event = await firstValueFrom(
      handleMock(
        new HttpRequest('GET', '/api/v1/projects/00000000-0000-4000-8000-000000000001/land/edges'),
        null,
      )!,
    );
    const { edges } = (event as HttpResponse<{ edges: { role: string }[] }>).body!;
    expect(edges.map((e) => e.role)).toEqual(['ROAD_FRONTAGE', 'SIDE', 'REAR', 'SIDE']);
  });

  it('returns only the selected project history and refuses stale writes', async () => {
    const requirements = { schemaVersion: 'bm-requirements/3.0', style: 'LINEAR' };
    expect(await request('first')).toEqual([]);
    await request('first', { expectedRevision: 0, requirements, floorCount: 2 });
    await expect(
      request('first', { expectedRevision: 0, requirements, floorCount: 2 }),
    ).rejects.toMatchObject({ status: 409, error: { code: 'STALE_REVISION' } });
    const updated = { ...requirements, style: 'L_SHAPED' };
    await request('first', { expectedRevision: 1, requirements: updated, floorCount: 2 });
    expect(await request('first')).toMatchObject([
      { revision: 1, requirements },
      { revision: 2, requirements: updated },
    ]);
    expect(await request('second')).toEqual([]);
  });
});
