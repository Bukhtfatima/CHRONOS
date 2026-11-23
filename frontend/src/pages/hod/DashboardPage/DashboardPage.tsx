import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { useDepartments } from '@/hooks/useAcademicData';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { PATHS } from '@/routes/paths';
import { AttentionCard } from './AttentionCard';
import { DashboardStats } from './DashboardStats';
import { headerSubtitle } from './dashboardData';
import { PublishedTimetableCard } from './PublishedTimetableCard';
import { QuickActionsCard } from './QuickActionsCard';
import { RecentActivityCard } from './RecentActivityCard';
import { useDashboardData } from './useDashboardData';
import './DashboardPage.css';

const DEPARTMENT_PARAMS = { page: 1, page_size: 100 };

/** Department Head home (design: dashboard() in docs/chronos.html). */
export function DashboardPage() {
  useDocumentTitle('Dashboard');
  const navigate = useNavigate();
  const data = useDashboardData();
  const departments = useDepartments(DEPARTMENT_PARAMS);
  const { timetablesQuery, timetables, publishedClass, publishedExam, newestPending } = data;

  const headerTimetable = publishedClass ?? timetables[0];
  const departmentName = departments.data?.items.find(
    (d) => d.department_id === headerTimetable?.department_id,
  )?.department_name;
  const { refetch: refetchList } = timetablesQuery;
  const refetchTimetables = useCallback(() => void refetchList(), [refetchList]);

  return (
    <div className="dashboard">
      <PageHeader
        title="Dashboard"
        subtitle={headerSubtitle(headerTimetable, departmentName)}
        actions={
          <Button
            variant="primary"
            icon="bolt"
            onClick={() => navigate(PATHS.departmentHead.generate)}
          >
            Generate timetable
          </Button>
        }
      />

      <DashboardStats data={data} />

      <div className="dashboard__main">
        <PublishedTimetableCard
          timetable={publishedClass}
          listLoading={timetablesQuery.isPending}
          listError={timetablesQuery.isError ? timetablesQuery.error : null}
          onRetryList={refetchTimetables}
        />
        <div className="dashboard__side">
          <AttentionCard data={data} />
          <QuickActionsCard
            pending={newestPending}
            downloadTarget={publishedClass ?? publishedExam}
            versions={timetables}
          />
        </div>
      </div>

      <RecentActivityCard timetables={timetables} />
    </div>
  );
}
