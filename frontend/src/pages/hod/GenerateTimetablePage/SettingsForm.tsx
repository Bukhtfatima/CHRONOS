import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/Button/Button';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { Icon } from '@/components/Icon/Icon';
import {
  SegmentedControl,
  type SegmentedOption,
} from '@/components/SegmentedControl/SegmentedControl';
import { Select, type SelectOption } from '@/components/Select/Select';
import { StatCard } from '@/components/StatCard/StatCard';
import { useResourceList, useSessions } from '@/hooks/useAcademicData';
import { useTimetables } from '@/hooks/useTimetables';
import type { Department, TimetableType } from '@/types';
import { formatDate } from '@/utils/date';
import { TIMETABLE_TYPE_LABELS } from '@/utils/labels';
import {
  DEFAULT_EXAM_DURATION,
  DEFAULT_SEMESTER,
  EXAM_DURATIONS,
  SEMESTERS,
  generateSchema,
  toGenerateRequest,
  type GenerateFormValues,
  type GenerateRequest,
} from './generateSchema';
import { defaultDatesFor, durationText } from './generateUtils';

const TYPE_OPTIONS: ReadonlyArray<SegmentedOption<TimetableType>> = [
  { value: 'CLASS', label: TIMETABLE_TYPE_LABELS.CLASS },
  { value: 'EXAMINATION', label: TIMETABLE_TYPE_LABELS.EXAMINATION },
];

const SEMESTER_OPTIONS: readonly SelectOption[] = SEMESTERS.map((s) => ({
  value: String(s),
  label: `Semester ${s}`,
}));

const EXAM_DURATION_OPTIONS: readonly SelectOption[] = EXAM_DURATIONS.map((minutes) => ({
  value: String(minutes),
  label: durationText(minutes),
}));

const RULES = [
  'A student never has two exams or classes at once',
  'A teacher is never in two places at once',
  'A room hosts one activity per time slot',
  'Room capacity covers the enrolled students',
  'Teacher availability is respected',
] as const;

/** Extra rule listed for examination timetables (FR-25). */
const EXAM_DURATION_RULE = 'Every paper gets the chosen exam duration';

export interface SettingsFormProps {
  /** Departments to choose from (at least one). */
  departments: readonly Department[];
  /** Timetable type selected when the form opens (from ?type=). */
  initialType: TimetableType;
  /** True while the generate request runs. */
  isGenerating: boolean;
  onGenerate: (request: GenerateRequest) => void;
}

/** All sessions fit on one page (a department has a few per year). */
const SESSION_LIST_PARAMS = { page: 1, page_size: 100 } as const;

/** Number shown in a data-count tile: "–" until the total is known. */
function countValue(query: { data?: { total: number } }) {
  return query.data ? query.data.total : '–';
}

/**
 * Left "Settings" card body: one form with type, department, semester and dates, plus the
 * exam duration for examination timetables (FR-25).
 */
export function SettingsForm({
  departments,
  initialType,
  isGenerating,
  onGenerate,
}: SettingsFormProps) {
  const typeLabelId = useId();
  const firstDepartment = departments[0]?.department_id ?? 0;
  const initialDates = defaultDatesFor(initialType, undefined, firstDepartment, DEFAULT_SEMESTER);

  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<GenerateFormValues>({
    resolver: zodResolver(generateSchema),
    defaultValues: {
      timetable_type: initialType,
      department_id: String(firstDepartment),
      semester: String(DEFAULT_SEMESTER),
      exam_duration: String(DEFAULT_EXAM_DURATION),
      ...initialDates,
    },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const [type, departmentValue, semesterValue] = useWatch({
    control,
    name: ['timetable_type', 'department_id', 'semester'],
  });
  const isExam = type === 'EXAMINATION';
  const rules: readonly string[] = isExam ? [...RULES, EXAM_DURATION_RULE] : RULES;
  const departmentId = Number(departmentValue);
  const semester = Number(semesterValue);

  // Earlier timetables of this department give the default scheduling period.
  const timetables = useTimetables({ department_id: departmentId });
  const defaults = useMemo(
    () => defaultDatesFor(type, timetables.data, departmentId, semester),
    [type, timetables.data, departmentId, semester],
  );

  // Follow the defaults (type toggle, department, semester) until the user picks dates.
  const datesEdited = useRef(false);
  useEffect(() => {
    if (datesEdited.current) return;
    setValue('start_date', defaults.start_date);
    setValue('end_date', defaults.end_date);
  }, [defaults.start_date, defaults.end_date, setValue]);
  const markDatesEdited = () => {
    datesEdited.current = true;
    setSessionId('');
  };

  // Academic sessions (FR-09): choosing one fills in its dates, which stay editable.
  const sessions = useSessions(SESSION_LIST_PARAMS);
  const [sessionId, setSessionId] = useState('');
  const sessionOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: 'Custom dates' },
      ...(sessions.data?.items ?? []).map((s) => ({
        value: String(s.session_id),
        label: `${s.name} (${formatDate(s.start_date)} – ${formatDate(s.end_date)})`,
      })),
    ],
    [sessions.data],
  );
  const chooseSession = (value: string) => {
    setSessionId(value);
    const chosen = sessions.data?.items.find((s) => String(s.session_id) === value);
    if (!chosen) return;
    datesEdited.current = true;
    setValue('start_date', chosen.start_date, { shouldValidate: true });
    setValue('end_date', chosen.end_date, { shouldValidate: true });
  };

  const departmentFilter = { page: 1, page_size: 1, department_id: departmentId };
  const students = useResourceList('students', departmentFilter);
  const courses = useResourceList('courses', departmentFilter);
  const teachers = useResourceList('teachers', departmentFilter);
  const rooms = useResourceList('rooms', { page: 1, page_size: 1 });
  const failedCounts = [students, courses, teachers, rooms].filter((q) => q.isError && !q.data);
  const retryCounts = () => {
    for (const query of failedCounts) void query.refetch();
  };

  const departmentOptions = useMemo<SelectOption[]>(
    () => departments.map((d) => ({ value: String(d.department_id), label: d.department_name })),
    [departments],
  );

  const onSubmit = handleSubmit((values) => onGenerate(toGenerateRequest(values)));

  return (
    <form className="gen-settings" onSubmit={onSubmit} noValidate aria-label="Settings">
      <div id={typeLabelId} className="field__label gen-settings__type-label">
        Timetable type
      </div>
      <Controller
        control={control}
        name="timetable_type"
        render={({ field }) => (
          <SegmentedControl
            labelledBy={typeLabelId}
            name={field.name}
            options={TYPE_OPTIONS}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />

      <FormField label="Department" error={errors.department_id?.message}>
        {(field) => (
          <Select {...field} options={departmentOptions} {...register('department_id')} />
        )}
      </FormField>

      <FormField label="Semester" error={errors.semester?.message}>
        {(field) => <Select {...field} options={SEMESTER_OPTIONS} {...register('semester')} />}
      </FormField>

      {isExam && (
        <FormField
          label="Exam duration"
          hint="Length of each paper."
          error={errors.exam_duration?.message}
        >
          {(field) => (
            <Select {...field} options={EXAM_DURATION_OPTIONS} {...register('exam_duration')} />
          )}
        </FormField>
      )}

      <FormField
        label="Academic session"
        hint="Fills in the start and end dates. Sessions are managed in Academic Data."
      >
        {(field) => (
          <Select
            {...field}
            options={sessionOptions}
            value={sessionId}
            onChange={(event) => chooseSession(event.target.value)}
          />
        )}
      </FormField>

      <div className="gen-settings__dates">
        <FormField label="Start date" error={errors.start_date?.message}>
          {(field) => (
            <Input
              {...field}
              type="date"
              {...register('start_date', { onChange: markDatesEdited })}
            />
          )}
        </FormField>
        <FormField label="End date" error={errors.end_date?.message}>
          {(field) => (
            <Input
              {...field}
              type="date"
              {...register('end_date', { onChange: markDatesEdited })}
            />
          )}
        </FormField>
      </div>

      <div className="gen-rules">
        <b className="gen-rules__title">Rules always enforced</b>
        <ul className="gen-rules__list">
          {rules.map((rule) => (
            <li key={rule} className="gen-rules__item">
              <Icon name="tick" className="gen-rules__tick" />
              {rule}
            </li>
          ))}
        </ul>
      </div>

      <div className="gen-counts" role="group" aria-label="Academic data">
        <StatCard compact label="Students" value={countValue(students)} />
        <StatCard compact label="Courses" value={countValue(courses)} />
        <StatCard compact label="Teachers" value={countValue(teachers)} />
        <StatCard compact label="Rooms" value={countValue(rooms)} />
      </div>
      {failedCounts.length > 0 && (
        <div className="gen-counts__error" role="alert">
          <span>Some data counts could not be loaded.</span>
          <Button type="button" variant="ghost" size="sm" onClick={retryCounts}>
            Try again
          </Button>
        </div>
      )}

      <Button
        type="submit"
        variant="primary"
        fullWidth
        icon="bolt"
        loading={isGenerating}
        loadingText="Generating…"
        className="gen-settings__submit"
      >
        Generate timetable
      </Button>
    </form>
  );
}
