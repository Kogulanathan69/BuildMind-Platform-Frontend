import { AppError } from '../../core/api/app-error';
import { authAlert } from './auth-messages';

describe('authAlert for a rejected registration', () => {
  const generic400 = new AppError({
    kind: 'validation',
    message: 'Bad Request',
    status: 400,
    correlationId: 'abc123',
  });

  it('explains the generic 400 without saying whether the account exists', () => {
    const view = authAlert(generic400, 'register');
    expect(view.heading).toBe('We could not create the account');
    expect(view.message).not.toContain('Bad Request');
    expect(view.message).toContain('8 to 15 characters');
    expect(view.message).toContain('sign in or reset your password');
    expect(view.reference).toBe('abc123');
  });

  it('keeps server field errors on the form and the generic wording for other screens', () => {
    const withFields = new AppError({
      kind: 'validation',
      message: 'x',
      fieldErrors: { email: ['Enter a valid email address.'] },
    });
    expect(authAlert(withFields, 'register').heading).toBe('Please check the form');
    expect(authAlert(generic400, 'forgot').heading).toBe('Please check the form');
  });
});
