import type {
  ChangeHistoryParams,
  CorrectionRequestListParams,
  Id,
  PageParams,
  PublicTimetableParams,
  TimetableListParams,
} from '@/types';

/**
 * All TanStack Query keys in one place, so mutations invalidate only what they affect.
 * Keys are hierarchical: invalidating ['timetables'] also invalidates every timetable query.
 */
export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
    setup: ['auth', 'setup'] as const,
  },
  resource: {
    all: (name: string) => [name] as const,
    list: (name: string, params?: object) => [name, 'list', params ?? {}] as const,
    detail: (name: string, id: string | number) => [name, 'detail', id] as const,
  },
  imports: {
    all: ['imports'] as const,
    history: (params?: Partial<PageParams>) => ['imports', 'history', params ?? {}] as const,
  },
  timetables: {
    all: ['timetables'] as const,
    lists: ['timetables', 'list'] as const,
    list: (params?: TimetableListParams) => ['timetables', 'list', params ?? {}] as const,
    detail: (id: Id) => ['timetables', 'detail', id] as const,
    mine: (type: string) => ['timetables', 'mine', type] as const,
    conflictsAll: ['timetables', 'conflicts'] as const,
    conflicts: (id: Id) => ['timetables', 'conflicts', id] as const,
  },
  correctionRequests: {
    all: ['correction-requests'] as const,
    list: (params?: CorrectionRequestListParams) =>
      ['correction-requests', 'list', params ?? {}] as const,
  },
  changeHistory: {
    all: ['change-history'] as const,
    list: (params: ChangeHistoryParams) => ['change-history', 'list', params] as const,
  },
  users: {
    all: ['users'] as const,
    list: (params?: object) => ['users', 'list', params ?? {}] as const,
  },
  public: {
    all: ['public'] as const,
    index: ['public', 'index'] as const,
    timetable: (params: PublicTimetableParams) => ['public', 'timetable', params] as const,
  },
};
