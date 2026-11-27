import type {
  CreateUserRequest,
  Id,
  Paginated,
  UpdateUserRequest,
  UserAccount,
  UserListParams,
} from '@/types';
import { api } from './client';

const one = (id: Id) => `/users/${encodeURIComponent(String(id))}`;

/** /users – sign-in accounts, Administrator only (FR-02 – FR-05). */
export const usersApi = {
  list: (params?: Partial<UserListParams>, signal?: AbortSignal) =>
    api.get<Paginated<UserAccount>>('/users', { query: params, signal }),
  create: (body: CreateUserRequest) => api.post<UserAccount>('/users', body),
  update: (id: Id, body: UpdateUserRequest) => api.patch<UserAccount>(one(id), body),
  /** Sets a new password and signs the account out everywhere (204). */
  resetPassword: (id: Id, password: string) =>
    api.post<undefined>(`${one(id)}/password`, { password }),
};
