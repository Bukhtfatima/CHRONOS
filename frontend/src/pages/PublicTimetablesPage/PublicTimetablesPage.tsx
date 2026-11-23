import { useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Icon } from '@/components/Icon/Icon';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { Pill } from '@/components/Pill/Pill';
import { deriveCourseColorIndex } from '@/components/TimetableGrid/timetableGridUtils';
import { useToast } from '@/components/Toast/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import {
  useDownloadPublicPdf,
  usePublicTimetable,
  usePublicTimetableIndex,
} from '@/hooks/usePublicTimetable';
import { PATHS } from '@/routes/paths';
import type { Department, PublicTimetable, PublicTimetableParams, TimetableEntry } from '@/types';
import { errorMessage } from '@/utils/errors';
import { CoursesCard, GoodToKnowCard } from './CoursesCard';
import { PublicFilters } from './PublicFilters';
import { PublicTimetableCard } from './PublicTimetableCard';
import {
  entriesOf,
  parseCompleteSelection,
  pdfFileName,
  resolveSelection,
  selectionToSearch,
  summarizeCourses,
  timetableTitle,
} from './publicTimetableUtils';
import './PublicTimetablesPage.css';

const NO_DEPARTMENTS: Department[] = [];
const NO_ENTRIES: TimetableEntry[] = [];

/**
 * Public, read-only timetable viewer for students (FR-70 – FR-72, design: publicView()).
 * No login. Uses only the /public/timetables endpoints, which return published versions only.
 */
export function PublicTimetablesPage() {
  useDocumentTitle('Published Timetables');
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const indexQuery = usePublicTimetableIndex();
  const index = indexQuery.data;

  // The filters live in the URL so a link to a timetable can be shared.
  const search = searchParams.toString();
  const selection = useMemo(
    () => (index ? resolveSelection(index, new URLSearchParams(search)) : undefined),
    [index, search],
  );
  // A shared link already names the timetable, so it is fetched in parallel with the index
  // instead of after it. Nothing is shown until the index has validated the selection.
  const linkSelection = useMemo(
    () => parseCompleteSelection(new URLSearchParams(search)),
    [search],
  );
  const querySelection = selection ?? (indexQuery.isPending ? linkSelection : undefined);
  const setSelection = useCallback(
    (next: PublicTimetableParams) => setSearchParams(selectionToSearch(next), { replace: true }),
    [setSearchParams],
  );

  const departments = index?.departments ?? NO_DEPARTMENTS;
  const timetableQuery = usePublicTimetable(querySelection);
  const raw = selection ? timetableQuery.data : undefined;
  // What is shown: only the entries of the returned (published) timetable, and the
  // department name from the index when the API leaves it empty.
  const shown = useMemo((): PublicTimetable | null => {
    if (!raw) return null;
    const entries = entriesOf(raw.timetable.timetable_id, raw.entries);
    const departmentName =
      raw.department_name ||
      departments.find((d) => d.department_id === raw.timetable.department_id)?.department_name ||
      '';
    return entries.length === raw.entries.length && departmentName === raw.department_name
      ? raw
      : { ...raw, entries, department_name: departmentName };
  }, [raw, departments]);
  // A failed background refetch keeps the timetable on screen instead of an error.
  const hasData = raw !== undefined;
  const entries = shown?.entries ?? NO_ENTRIES;
  const colorIndex = useMemo(() => deriveCourseColorIndex(entries), [entries]);
  const courses = useMemo(() => summarizeCourses(entries, colorIndex), [entries, colorIndex]);

  const selectionTitle = selection
    ? timetableTitle(
        selection.timetable_type,
        departments.find((d) => d.department_id === selection.department_id)?.department_name,
        selection.semester,
      )
    : 'Published timetable';

  const { refetch: refetchTimetable } = timetableQuery;
  const retryTimetable = useCallback(() => void refetchTimetable(), [refetchTimetable]);

  const download = useDownloadPublicPdf();
  const downloadPdf = () => {
    if (!shown) return;
    const { timetable } = shown;
    const name = `${timetableTitle(timetable.timetable_type, shown.department_name, timetable.semester)} · Version ${timetable.version}`;
    download.mutate(
      {
        timetableId: timetable.timetable_id,
        fileName: pdfFileName(
          shown.department_name,
          timetable.semester,
          timetable.timetable_type,
          timetable.version,
        ),
      },
      {
        onSuccess: () =>
          toast.show({ tone: 'success', title: 'Download started', message: `${name} (PDF)` }),
        onError: (error) =>
          toast.show({
            tone: 'error',
            title: 'The PDF could not be downloaded.',
            message: errorMessage(error),
          }),
      },
    );
  };

  const timetableLoading =
    indexQuery.isPending || (selection !== undefined && timetableQuery.isPending);
  // A failed load is not "no courses": both cards say the load failed.
  const timetableFailed = !hasData && timetableQuery.isError;

  return (
    <div className="public">
      <header className="public__topbar">
        <div className="public__brand">
          <span className="public__logo" aria-hidden="true">
            <Icon name="clock" />
          </span>
          CHRONOS
          <span className="public__brand-sub">Published Timetables</span>
        </div>
        <div className="public__topbar-right">
          <Pill tone="dark">Public · no login required</Pill>
          <Link to={PATHS.login} className="public__signin">
            Staff sign in →
          </Link>
        </div>
      </header>
      <main className="public__main">
        <PageHeader
          title="Find your timetable"
          subtitle="Only timetables approved and published by the Department Head appear here."
          actions={
            <Button
              variant="primary"
              icon="down"
              disabled={!shown}
              loading={download.isPending}
              loadingText="Preparing…"
              onClick={downloadPdf}
            >
              Download PDF
            </Button>
          }
        />

        {indexQuery.isError ? (
          <ErrorState
            title="Published timetables could not be loaded."
            onRetry={() => void indexQuery.refetch()}
          />
        ) : (
          <>
            <PublicFilters
              departments={departments}
              selection={selection}
              onChange={setSelection}
              isLoading={indexQuery.isPending}
            />
            <div className="public__layout">
              <PublicTimetableCard
                selectionTitle={selectionTitle}
                data={hasData ? shown : undefined}
                isLoading={timetableLoading}
                error={timetableFailed ? timetableQuery.error : null}
                onRetry={retryTimetable}
                colorIndex={colorIndex}
              />
              <div className="public__side">
                <CoursesCard
                  courses={courses}
                  isLoading={timetableLoading}
                  isError={timetableFailed}
                />
                <GoodToKnowCard />
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
