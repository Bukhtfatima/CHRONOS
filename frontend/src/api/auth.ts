import type { LoginRequest, User } from '@/types';
import { ApiError, api, isApiError } from './client';

export const INVALID_LOGIN_MESSAGE = 'Incorrect email or password.';

/** /auth endpoints. The session lives in an httpOnly cookie set by the server. */
export const authApi = {
  /** POST /auth/login. Wrong credentials become one generic message (no account probing). */
  async login(body: LoginRequest): Promise<User> {
    try {
      return await api.post<User>('/auth/login', body, { skipUnauthorizedHandler: true });
    } catch (error) {
      if (isApiError(error, 401) || isApiError(error, 400) || isApiError(error, 422)) {
        throw new ApiError(error.status, undefined, INVALID_LOGIN_MESSAGE);
      }
      throw error;
    }
  },

  /** POST /auth/logout. Clears the session cookie on the server. */
  async logout(): Promise<void> {
    return api.post<undefined>('/auth/logout', undefined, { skipUnauthorizedHandler: true });
  },

  /** GET /auth/me. Returns null when nobody is signed in (401). */
  async me(signal?: AbortSignal): Promise<User | null> {
    try {
      return await api.get<User>('/auth/me', { signal, skipUnauthorizedHandler: true });
    } catch (error) {
      if (isApiError(error, 401)) return null;
      throw error;
    }
  },
};
