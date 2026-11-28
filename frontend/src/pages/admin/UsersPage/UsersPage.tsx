import { useMemo, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { Pill } from '@/components/Pill/Pill';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import { useDepartments } from '@/hooks/useAcademicData';
import { useAuth } from '@/hooks/useAuth';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useUpdateUser, useUsers } from '@/hooks/useUsers';
import { ROLES, type Role, type UserAccount } from '@/types';
import { formatRelativeDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { ROLE_LABELS } from '@/utils/labels';
import { AccountFormModal } from './AccountFormModal';
import { EditAccountModal } from './EditAccountModal';
import { ResetPasswordModal } from './ResetPasswordModal';
import './UsersPage.css';

const PAGE_SIZE = 20;

/**
 * Users (FR-02 – FR-05): every sign-in account. The Administrator creates Department Head and
 * Administrator accounts, sets new passwords (also for teachers) and deactivates accounts.
 * Display only: the backend allows these calls for Administrators alone.
 */
export function UsersPage() {
  useDocumentTitle('Users');
  const toast = useToast();
  const { user: me } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [adding, setAdding] = useState(false);
  const [addFormKey, setAddFormKey] = useState(0);
  const [resetFor, setResetFor] = useState<UserAccount | null>(null);
  const [editFor, setEditFor] = useState<UserAccount | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const users = useUsers({
    page,
    page_size: PAGE_SIZE,
    search: debouncedSearch || undefined,
    role: role || undefined,
  });
  const departments = useDepartments({ page: 1, page_size: 100 });
  const updateUser = useUpdateUser();
  const departmentList = useMemo(() => departments.data?.items ?? [], [departments.data]);
  const departmentName = useMemo(() => {
    const names = new Map(departmentList.map((d) => [d.department_id, d.department_name]));
    return (id: number | null) => (id === null ? '—' : (names.get(id) ?? `Department ${id}`));
  }, [departmentList]);

  const toggleActive = (account: UserAccount) =>
    updateUser.mutate(
      { id: account.user_id, body: { is_active: !account.is_active } },
      {
        onSuccess: (updated) =>
          toast.show({
            tone: 'success',
            title: updated.is_active ? 'Account activated' : 'Account deactivated',
            message: updated.is_active
              ? `${updated.name} can sign in again.`
              : `${updated.name} was signed out and can no longer sign in.`,
          }),
        onError: (error) =>
          toast.show({ tone: 'error', title: 'Not saved', message: errorMessage(error) }),
      },
    );

  const columns: ReadonlyArray<DataTableColumn<UserAccount>> = [
    {
      key: 'name',
      header: 'Name',
      render: (a) => (
        <span className="users-name">
          <b>{a.name}</b>
          <span className="users-name__email">{a.email}</span>
        </span>
      ),
    },
    { key: 'role', header: 'Role', render: (a) => ROLE_LABELS[a.role], nowrap: true },
    { key: 'department', header: 'Department', render: (a) => departmentName(a.department_id) },
    {
      key: 'status',
      header: 'Status',
      render: (a) => (
        <Pill tone={a.is_active ? 'green' : 'gray'}>{a.is_active ? 'Active' : 'Inactive'}</Pill>
      ),
      nowrap: true,
    },
    {
      key: 'last_login',
      header: 'Last sign-in',
      render: (a) => (a.last_login_at ? formatRelativeDateTime(a.last_login_at) : 'Never'),
      nowrap: true,
    },
    {
      key: 'actions',
      header: 'Actions',
      srOnlyHeader: true,
      align: 'right',
      nowrap: true,
      render: (a) => (
        <span className="users-actions">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setEditFor(a)}
            aria-label={`Edit ${a.name}`}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setResetFor(a)}
            aria-label={`Set a new password for ${a.name}`}
          >
            Set password
          </Button>
          {a.user_id !== me?.user_id && (
            <Button
              size="sm"
              variant={a.is_active ? 'danger' : 'secondary'}
              onClick={() => toggleActive(a)}
              disabled={updateUser.isPending}
              aria-label={`${a.is_active ? 'Deactivate' : 'Activate'} ${a.name}`}
            >
              {a.is_active ? 'Deactivate' : 'Activate'}
            </Button>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Sign-in accounts for Administrators, Department Heads and Teachers."
        actions={
          <Button
            variant="primary"
            icon="plus"
            onClick={() => {
              setAddFormKey((key) => key + 1);
              setAdding(true);
            }}
          >
            Add account
          </Button>
        }
      />
      <Card>
        <div className="users-toolbar">
          <FormField label="Search users" labelHidden className="users-toolbar__search">
            {(field) => (
              <Input
                {...field}
                type="search"
                placeholder="Search by name or email"
                value={search}
                maxLength={100}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            )}
          </FormField>
          <FormField label="Filter by role" labelHidden>
            {(field) => (
              <Select
                {...field}
                value={role}
                options={[
                  { value: '', label: 'All roles' },
                  ...ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
                ]}
                onChange={(event) => {
                  setRole(event.target.value as Role | '');
                  setPage(1);
                }}
              />
            )}
          </FormField>
        </div>
        <DataTable
          caption="Users"
          columns={columns}
          rows={users.data?.items ?? []}
          getRowKey={(a) => a.user_id}
          isLoading={users.isPending}
          isError={users.isError && !users.data}
          errorMessage={errorMessage(users.error)}
          onRetry={() => void users.refetch()}
          emptyMessage={
            debouncedSearch || role ? 'No users match your search.' : 'No accounts yet.'
          }
          pagination={
            users.data
              ? {
                  page: users.data.page,
                  pageSize: users.data.page_size,
                  total: users.data.total,
                  onPageChange: setPage,
                  itemLabel: 'users',
                }
              : undefined
          }
        />
      </Card>
      <AccountFormModal
        key={addFormKey}
        open={adding}
        onClose={() => setAdding(false)}
        departments={departmentList}
      />
      <EditAccountModal
        key={`edit-${editFor?.user_id ?? 'closed'}`}
        account={editFor}
        onClose={() => setEditFor(null)}
        departments={departmentList}
      />
      <ResetPasswordModal
        key={resetFor?.user_id ?? 'closed'}
        account={resetFor}
        onClose={() => setResetFor(null)}
      />
    </>
  );
}
