import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { useToast } from '@/components/Toast/useToast';
import { useDepartments } from '@/hooks/useAcademicData';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useGenerateTimetable, useTimetable, useTimetableConflicts } from '@/hooks/useTimetables';
import type { Department, GenerateTimetableResponse, Id } from '@/types';
import { errorMessage } from '@/utils/errors';
import { GenerateResult } from './GenerateResult';
import type { GenerateRequest } from './generateSchema';
import { SettingsForm } from './SettingsForm';
import { parseTimetableId, parseTimetableType } from './generateUtils';
import './GenerateTimetablePage.css';

const DEPARTMENT_PARAMS = { page: 1, page_size: 100 } as const;

/**
 * Generate Timetable (FR-30 – FR-41, Figure 3): choose the settings, generate a draft,
 * check it for conflicts and send it to review. ?type=EXAMINATION preselects the type and
 * ?id=<timetable id> reopens a generated draft (set automatically after generating).
 */
export function GenerateTimetablePage() {
  useDocumentTitle('Generate Timetable');
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  // The type in the URL only sets the starting value; the form owns it afterwards.
  const [initialType] = useState(() => parseTimetableType(searchParams.get('type')));
  const timetableId = parseTimetableId(searchParams.get('id'));

  const { user } = useAuth();
  const departments = useDepartments(DEPARTMENT_PARAMS);
  const generate = useGenerateTimetable();
  const [generated, setGenerated] = useState<GenerateTimetableResponse | null>(null);
  const { mutate: runGenerate } = generate;

  const handleGenerate = useCallback(
    (request: GenerateRequest) =>
      runGenerate(request, {
        onSuccess: (result) => {
          setGenerated(result);
          toast.show({
            tone: 'success',
            title: `Draft v${result.timetable.version} generated`,
            message:
              result.conflicts.conflicts.length === 0
                ? 'No conflicts found. Check the entries, then send it to review.'
                : 'The draft has conflicts. Check the conflict report below.',
          });
          setSearchParams(
            (previous) => {
              const next = new URLSearchParams(previous);
              next.set('type', request.timetable_type);
              next.set('id', String(result.timetable.timetable_id));
              return next;
            },
            { replace: true },
          );
        },
        onError: (error) =>
          toast.show({
            tone: 'error',
            title: 'Could not generate the timetable',
            message: errorMessage(error),
          }),
      }),
    [runGenerate, setSearchParams, toast],
  );

  const departmentList = departments.data?.items;
  // A Department Head may only generate for their own department (the server refuses others),
  // so the form offers just that one; other roles see every department.
  const ownDepartment = user?.department_id;
  const selectable = useMemo(() => {
    if (!departmentList || !ownDepartment) return departmentList;
    const own = departmentList.filter((d) => d.department_id === ownDepartment);
    return own.length > 0 ? own : departmentList;
  }, [departmentList, ownDepartment]);

  // Keep the form mounted while departments are known, even if a background refetch fails,
  // so a temporary network error never wipes the user's settings.
  let settings;
  if (selectable && selectable.length > 0) {
    settings = (
      <SettingsForm
        departments={selectable}
        initialType={initialType}
        isGenerating={generate.isPending}
        onGenerate={handleGenerate}
      />
    );
  } else if (departmentList) {
    settings = (
      <EmptyState
        compact
        title="No departments yet"
        description="An administrator must add a department before a timetable can be generated."
      />
    );
  } else if (departments.isError) {
    settings = (
      <ErrorState
        title="The settings could not be loaded."
        error={departments.error}
        onRetry={() => void departments.refetch()}
      />
    );
  } else {
    settings = <LoadingSpinner label="Loading departments…" />;
  }

  return (
    <div className="gen-page">
      <PageHeader
        title="Generate Timetable"
        subtitle="Choose what to schedule. CHRONOS builds a draft and checks it for conflicts before you review it."
      />
      <div className="gen-page__grid">
        <Card title="Settings">{settings}</Card>
        <Card aria-label="Generated draft" aria-busy={generate.isPending || undefined}>
          <ResultPanel
            timetableId={timetableId}
            generated={generated}
            departments={departmentList}
          />
        </Card>
      </div>
    </div>
  );
}

interface ResultPanelProps {
  timetableId: Id | undefined;
  /** Response of the last generate call, used until the queries have the same data. */
  generated: GenerateTimetableResponse | null;
  departments: readonly Department[] | undefined;
}

/** Right card body: empty state, the reopened/generated draft, or its loading and error states. */
function ResultPanel({ timetableId, generated, departments }: ResultPanelProps) {
  const detail = useTimetable(timetableId);
  const conflicts = useTimetableConflicts(timetableId);
  const fallback = generated && generated.timetable.timetable_id === timetableId ? generated : null;

  const timetable = detail.data?.timetable ?? fallback?.timetable;
  const entries = detail.data?.entries ?? fallback?.entries;
  const report = conflicts.data ?? fallback?.conflicts;
  const departmentName = useMemo(
    () => departments?.find((d) => d.department_id === timetable?.department_id)?.department_name,
    [departments, timetable?.department_id],
  );

  if (timetableId === undefined) {
    return (
      <EmptyState
        icon="bolt"
        title="No draft generated yet"
        description="Choose the settings and select Generate timetable. The draft appears here with its conflict check."
      />
    );
  }
  if (!timetable || !entries) {
    if (detail.isError) {
      return (
        <ErrorState
          title="This timetable could not be opened."
          error={detail.error}
          onRetry={() => void detail.refetch()}
        />
      );
    }
    return <LoadingSpinner label="Loading the draft…" />;
  }
  // A failed conflict check only replaces the conflict summary; the draft, its entries and
  // downloads stay available.
  return (
    <GenerateResult
      key={timetable.timetable_id}
      timetable={timetable}
      entries={entries}
      conflicts={report}
      conflictCheck={{
        isError: conflicts.isError,
        error: conflicts.error,
        retry: () => void conflicts.refetch(),
      }}
      departmentName={departmentName}
    />
  );
}
