import { HttpRequest, HttpResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { handleMock, resetMockState } from './mock-backend';
import './mock-auth';
import { DEMO_OTP_CODE, DEMO_OTP_EMAIL } from './mock-email-otp';

describe('mock email verification after registration', () => {
  beforeEach(() => resetMockState());

  async function post<T>(path: string, body: unknown): Promise<T> {
    const event = await firstValueFrom(
      handleMock(new HttpRequest('POST', `/api/v1/${path}`, body), null)!,
    );
    return (event as HttpResponse<T>).body!;
  }

  it('verifies with the password chosen at registration, which the 15 character limit allows', async () => {
    const account = { email: DEMO_OTP_EMAIL, password: 'DemoPass-12345' };
    await post('auth/register', { ...account, confirmPassword: account.password });
    const { challengeId } = await post<{ challengeId: string }>('auth/send-otp', account);
    expect(await post('auth/verify-otp', { ...account, challengeId, code: DEMO_OTP_CODE })).toEqual(
      {
        verified: true,
      },
    );
  });
});
