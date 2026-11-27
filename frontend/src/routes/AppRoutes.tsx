import { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { AppLayout } from './AppLayout';
import { lazyPage } from './lazyPage';
import { HOME_BY_ROLE, PATHS } from './paths';
import { FullPageLoader, ProtectedRoute, SessionCheckError } from './ProtectedRoute';

// Every page is a separate chunk (project performance rule).
const LoginPage = lazyPage(() => import('@/pages/LoginPage/LoginPage'), 'LoginPage');
const PublicTimetablesPage = lazyPage(
  () => import('@/pages/PublicTimetablesPage/PublicTimetablesPage'),
  'PublicTimetablesPage',
);
const SetupPage = lazyPage(() => import('@/pages/SetupPage/SetupPage'), 'SetupPage');
const UsersPage = lazyPage(() => import('@/pages/admin/UsersPage/UsersPage'), 'UsersPage');
const NotFoundPage = lazyPage(() => import('@/pages/NotFoundPage/NotFoundPage'), 'NotFoundPage');

const DashboardPage = lazyPage(
  () => import('@/pages/hod/DashboardPage/DashboardPage'),
  'DashboardPage',
);
const GenerateTimetablePage = lazyPage(
  () => import('@/pages/hod/GenerateTimetablePage/GenerateTimetablePage'),
  'GenerateTimetablePage',
);
const ReviewApprovalPage = lazyPage(
  () => import('@/pages/hod/ReviewApprovalPage/ReviewApprovalPage'),
  'ReviewApprovalPage',
);
const AcademicDataPage = lazyPage(
  () => import('@/pages/admin/AcademicDataPage/AcademicDataPage'),
  'AcademicDataPage',
);
const ExcelImportPage = lazyPage(
  () => import('@/pages/admin/ExcelImportPage/ExcelImportPage'),
  'ExcelImportPage',
);
const MyTimetablePage = lazyPage(
  () => import('@/pages/teacher/MyTimetablePage/MyTimetablePage'),
  'MyTimetablePage',
);
const AvailabilityPage = lazyPage(
  () => import('@/pages/teacher/AvailabilityPage/AvailabilityPage'),
  'AvailabilityPage',
);

/** "/" sends signed-in users to their home page and everyone else to sign in. */
function RootRedirect() {
  const { status, role, retrySession } = useAuth();
  if (status === 'loading') return <FullPageLoader label="Checking your session…" />;
  if (status === 'error') return <SessionCheckError onRetry={retrySession} />;
  return <Navigate to={role ? HOME_BY_ROLE[role] : PATHS.login} replace />;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        <Route path={PATHS.root} element={<RootRedirect />} />

        {/* Public */}
        <Route path={PATHS.login} element={<LoginPage />} />
        <Route path={PATHS.setup} element={<SetupPage />} />
        <Route path={PATHS.publicTimetables} element={<PublicTimetablesPage />} />

        {/* Signed in: shared shell, then one guard per role */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route element={<ProtectedRoute allow={['DEPARTMENT_HEAD']} />}>
              <Route
                path="/hod"
                element={<Navigate to={PATHS.departmentHead.dashboard} replace />}
              />
              <Route path={PATHS.departmentHead.dashboard} element={<DashboardPage />} />
              <Route path={PATHS.departmentHead.generate} element={<GenerateTimetablePage />} />
              <Route path={PATHS.departmentHead.review} element={<ReviewApprovalPage />} />
            </Route>
            <Route element={<ProtectedRoute allow={['ADMINISTRATOR']} />}>
              <Route
                path="/admin"
                element={<Navigate to={PATHS.administrator.academicData} replace />}
              />
              <Route path={PATHS.administrator.academicData} element={<AcademicDataPage />} />
              <Route path={PATHS.administrator.excelImport} element={<ExcelImportPage />} />
              <Route path={PATHS.administrator.users} element={<UsersPage />} />
            </Route>
            <Route element={<ProtectedRoute allow={['TEACHER']} />}>
              <Route
                path="/teacher"
                element={<Navigate to={PATHS.teacher.myTimetable} replace />}
              />
              <Route path={PATHS.teacher.myTimetable} element={<MyTimetablePage />} />
              <Route path={PATHS.teacher.availability} element={<AvailabilityPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
