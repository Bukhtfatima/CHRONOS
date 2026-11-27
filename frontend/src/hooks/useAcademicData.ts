import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  availabilityApi,
  coursesApi,
  departmentsApi,
  enrollmentsApi,
  roomsApi,
  sessionsApi,
  studentsApi,
  teachersApi,
} from '@/api';
import type { Paginated, ReplaceAvailabilityRequest } from '@/types';
import { queryKeys } from './queryKeys';

/** Academic data resources managed by administrators (FR-06 – FR-13). */
const RESOURCES = {
  students: studentsApi,
  teachers: teachersApi,
  courses: coursesApi,
  departments: departmentsApi,
  rooms: roomsApi,
  sessions: sessionsApi,
  enrollments: enrollmentsApi,
  availability: availabilityApi,
} as const;

export type ResourceName = keyof typeof RESOURCES;
type Api<R extends ResourceName> = (typeof RESOURCES)[R];
export type ResourceEntity<R extends ResourceName> = Awaited<ReturnType<Api<R>['get']>>;
export type ResourceKey<R extends ResourceName> = Parameters<Api<R>['get']>[0];
export type ResourceCreate<R extends ResourceName> = Parameters<Api<R>['create']>[0];
export type ResourceUpdate<R extends ResourceName> = Parameters<Api<R>['update']>[1];
export type ResourceListParams<R extends ResourceName> = NonNullable<Parameters<Api<R>['list']>[0]>;

// The resource map is heterogeneous; these helpers view one entry through a common shape.
interface AnyResourceApi {
  list(params: unknown, signal?: AbortSignal): Promise<unknown>;
  get(id: unknown, signal?: AbortSignal): Promise<unknown>;
  create(body: unknown): Promise<unknown>;
  update(id: unknown, body: unknown): Promise<unknown>;
  remove(id: unknown): Promise<void>;
}
const apiFor = (name: ResourceName) => RESOURCES[name] as unknown as AnyResourceApi;

/** Paginated list of a resource. Keeps the previous page visible while the next one loads. */
export function useResourceList<R extends ResourceName>(
  name: R,
  params?: Partial<ResourceListParams<R>>,
) {
  return useQuery({
    queryKey: queryKeys.resource.list(name, params),
    queryFn: ({ signal }) =>
      apiFor(name).list(params, signal) as Promise<Paginated<ResourceEntity<R>>>,
    placeholderData: keepPreviousData,
  });
}

/** One record of a resource. Disabled until an id is given. */
export function useResource<R extends ResourceName>(name: R, id: ResourceKey<R> | undefined) {
  return useQuery({
    queryKey: queryKeys.resource.detail(name, id ?? ''),
    queryFn: ({ signal }) => apiFor(name).get(id, signal) as Promise<ResourceEntity<R>>,
    enabled: id !== undefined,
  });
}

export function useCreateResource<R extends ResourceName>(name: R) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ResourceCreate<R>) =>
      apiFor(name).create(body) as Promise<ResourceEntity<R>>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.resource.all(name) }),
  });
}

export function useUpdateResource<R extends ResourceName>(name: R) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: ResourceKey<R>; body: ResourceUpdate<R> }) =>
      apiFor(name).update(id, body) as Promise<ResourceEntity<R>>,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.resource.all(name) }),
  });
}

export function useDeleteResource<R extends ResourceName>(name: R) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: ResourceKey<R>) => apiFor(name).remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.resource.all(name) }),
  });
}

/* ---- Named list hooks for readability in pages ---- */

export const useStudents = (params?: Partial<ResourceListParams<'students'>>) =>
  useResourceList('students', params);
export const useTeachers = (params?: Partial<ResourceListParams<'teachers'>>) =>
  useResourceList('teachers', params);
export const useCourses = (params?: Partial<ResourceListParams<'courses'>>) =>
  useResourceList('courses', params);
export const useDepartments = (params?: Partial<ResourceListParams<'departments'>>) =>
  useResourceList('departments', params);
export const useSessions = (params?: Partial<ResourceListParams<'sessions'>>) =>
  useResourceList('sessions', params);
export const useRooms = (params?: Partial<ResourceListParams<'rooms'>>) =>
  useResourceList('rooms', params);
export const useEnrollments = (params?: Partial<ResourceListParams<'enrollments'>>) =>
  useResourceList('enrollments', params);
export const useAvailability = (params?: Partial<ResourceListParams<'availability'>>) =>
  useResourceList('availability', params);

/** "Submit availability" on the teacher page (FR-60). */
export function useReplaceAvailability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ReplaceAvailabilityRequest) => availabilityApi.replace(body),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.resource.all('availability') }),
  });
}
