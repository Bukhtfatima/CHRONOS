import { useMemo } from 'react';
import { useCourses, useDepartments, useTeachers } from '@/hooks/useAcademicData';
import type { Course, Department, Teacher } from '@/types';
import { LOOKUP_LIST_PARAMS, buildLookups, type LookupName, type Lookups } from './academicUtils';

const NO_DEPARTMENTS: readonly Department[] = [];
const NO_COURSES: readonly Course[] = [];
const NO_TEACHERS: readonly Teacher[] = [];

/** Loading state of one lookup list. */
export interface LookupStatus {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export interface AcademicLookups {
  lookups: Lookups;
  /** State of each list, so a tab only waits for (or fails on) the lists it uses. */
  status: Record<LookupName, LookupStatus>;
}

/** Combined state of the lookup lists a tab needs (see TabMeta.lookups). */
export interface NeededLookups {
  /** Every needed list is loaded. */
  isReady: boolean;
  /** A needed list is still loading (and none has failed). */
  isPending: boolean;
  isError: boolean;
  error: unknown;
  /** Reloads the needed lists that failed. */
  refetch: () => void;
}

/**
 * Department, course and teacher lists used for names in table cells and for form options.
 * Same query keys as the other pages, so they are shared through the cache.
 */
export function useAcademicLookups(): AcademicLookups {
  const departments = useDepartments(LOOKUP_LIST_PARAMS);
  const courses = useCourses(LOOKUP_LIST_PARAMS);
  const teachers = useTeachers(LOOKUP_LIST_PARAMS);

  const departmentItems = departments.data?.items ?? NO_DEPARTMENTS;
  const courseItems = courses.data?.items ?? NO_COURSES;
  const teacherItems = teachers.data?.items ?? NO_TEACHERS;
  const lookups = useMemo(
    () => buildLookups(departmentItems, courseItems, teacherItems),
    [departmentItems, courseItems, teacherItems],
  );

  const toStatus = (query: typeof departments | typeof courses | typeof teachers) => ({
    isPending: query.isPending && !query.isError,
    isError: query.isError,
    error: query.error,
    refetch: () => void query.refetch(),
  });

  return {
    lookups,
    status: {
      departments: toStatus(departments),
      courses: toStatus(courses),
      teachers: toStatus(teachers),
    },
  };
}

/** Folds the state of the lists in `names` into one (no names: always ready). */
export function neededLookups(
  { status }: AcademicLookups,
  names: readonly LookupName[],
): NeededLookups {
  const states = names.map((name) => status[name]);
  const failed = states.filter((state) => state.isError);
  return {
    isReady: states.every((state) => !state.isPending && !state.isError),
    isPending: failed.length === 0 && states.some((state) => state.isPending),
    isError: failed.length > 0,
    error: failed[0]?.error,
    refetch: () => failed.forEach((state) => state.refetch()),
  };
}
