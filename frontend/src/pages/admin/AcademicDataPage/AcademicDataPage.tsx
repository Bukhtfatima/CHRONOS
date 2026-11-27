import { useCallback, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { Icon } from '@/components/Icon/Icon';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { PATHS } from '@/routes/paths';
import { AcademicTabs } from './AcademicTabs';
import { TAB_PANEL_ID, TAB_PARAM, parseTab, tabElementId, type TabId } from './academicUtils';
import { LastImportBanner } from './LastImportBanner';
import { ResourcePanel } from './ResourcePanel';
import {
  AVAILABILITY_TAB,
  COURSES_TAB,
  DEPARTMENTS_TAB,
  ENROLLMENTS_TAB,
  ROOMS_TAB,
  SESSIONS_TAB,
  STUDENTS_TAB,
  TEACHERS_TAB,
} from './tabs';
import { useAcademicLookups, type AcademicLookups } from './useAcademicLookups';
import './AcademicDataPage.css';

const PAGE_TITLE = 'Academic Data';

/**
 * Academic Data (Figure: academic). The Administrator browses, adds, edits and deletes the
 * records CHRONOS builds timetables from (FR-06 – FR-13). The open tab is kept in ?tab=.
 * The FastAPI backend checks the role and validates every change again.
 */
export function AcademicDataPage() {
  useDocumentTitle(PAGE_TITLE);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get(TAB_PARAM));
  const [departmentId, setDepartmentId] = useState('');
  const [adding, setAdding] = useState(false);
  const lookups = useAcademicLookups();

  const selectTab = useCallback(
    (next: TabId) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          params.set(TAB_PARAM, next);
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const closeAdd = useCallback(() => setAdding(false), []);

  return (
    <>
      <PageHeader
        title={PAGE_TITLE}
        subtitle="Everything CHRONOS needs to build a valid timetable."
        actions={
          <>
            <Link
              to={PATHS.administrator.excelImport}
              className="btn btn--secondary academic-page-link"
            >
              <Icon name="up" />
              Import from Excel
            </Link>
            <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
              Add record
            </Button>
          </>
        }
      />

      <LastImportBanner />

      <Card className="academic-card" aria-label={PAGE_TITLE}>
        <AcademicTabs active={tab} onChange={selectTab} />
        <div id={TAB_PANEL_ID} role="tabpanel" aria-labelledby={tabElementId(tab)}>
          <TabContent
            key={tab}
            tab={tab}
            lookups={lookups}
            departmentId={departmentId}
            onDepartmentChange={setDepartmentId}
            adding={adding}
            onAddClose={closeAdd}
          />
        </div>
      </Card>
    </>
  );
}

interface TabContentProps {
  tab: TabId;
  lookups: AcademicLookups;
  departmentId: string;
  onDepartmentChange: (departmentId: string) => void;
  adding: boolean;
  onAddClose: () => void;
}

/** Picks the tab config. A switch keeps each config's record and form types exact. */
function TabContent({ tab, ...props }: TabContentProps): ReactNode {
  switch (tab) {
    case 'students':
      return <ResourcePanel config={STUDENTS_TAB} {...props} />;
    case 'teachers':
      return <ResourcePanel config={TEACHERS_TAB} {...props} />;
    case 'courses':
      return <ResourcePanel config={COURSES_TAB} {...props} />;
    case 'enrollments':
      return <ResourcePanel config={ENROLLMENTS_TAB} {...props} />;
    case 'departments':
      return <ResourcePanel config={DEPARTMENTS_TAB} {...props} />;
    case 'sessions':
      return <ResourcePanel config={SESSIONS_TAB} {...props} />;
    case 'rooms':
      return <ResourcePanel config={ROOMS_TAB} {...props} />;
    case 'availability':
      return <ResourcePanel config={AVAILABILITY_TAB} {...props} />;
  }
}
