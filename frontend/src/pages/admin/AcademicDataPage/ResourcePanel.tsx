import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FieldValues } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { isApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { DataTable, type DataTableColumn } from '@/components/DataTable/DataTable';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Input } from '@/components/FormField/Input';
import { FormField } from '@/components/FormField/FormField';
import { Icon } from '@/components/Icon/Icon';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import {
  useDeleteResource,
  useResourceList,
  type ResourceEntity,
  type ResourceListParams,
} from '@/hooks/useAcademicData';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { queryKeys } from '@/hooks/queryKeys';
import { getPageCount } from '@/components/DataTable/paginationUtils';
import {
  PAGE_SIZE,
  SEARCH_DEBOUNCE_MS,
  capitalize,
  deleteErrorMessage,
  emptyMessage,
  type LookupName,
  type Lookups,
  type TabId,
} from './academicUtils';
import { RecordFormModal } from './RecordFormModal';
import type { TabConfig } from './tabs';
import { neededLookups, type AcademicLookups } from './useAcademicLookups';

export interface ResourcePanelProps<R extends TabId, V extends FieldValues> {
  config: TabConfig<R, V>;
  lookups: AcademicLookups;
  /** Department filter value ('' = all departments). Shared by the tabs that have one. */
  departmentId: string;
  onDepartmentChange: (departmentId: string) => void;
  /** The header's "Add record" button was pressed. */
  adding: boolean;
  onAddClose: () => void;
}

type Editing<R extends TabId> = { record: ResourceEntity<R> } | null;

/** Id of the lookup error message (described-by of the disabled department filter). */
const LOOKUP_ERROR_ID = 'academic-lookup-error';

/**
 * Content of one tab: search + department filter, the paginated table (server-side, 10 rows
 * per page) and the Add / Edit / Delete dialogs. Rendered with key={tab}, so switching tabs
 * starts with an empty search on page 1.
 */
export function ResourcePanel<R extends TabId, V extends FieldValues>({
  config,
  lookups,
  departmentId,
  onDepartmentChange,
  adding,
  onAddClose,
}: ResourcePanelProps<R, V>) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  const department = config.hasDepartment ? departmentId : '';

  // A new search or filter starts on page 1. Adjusted while rendering, so the old page is
  // never requested with the new search.
  const filterKey = `${search}\u0000${department}`;
  const [page, setPage] = useState(1);
  const [pageFilterKey, setPageFilterKey] = useState(filterKey);
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey);
    setPage(1);
  }

  const params = {
    page,
    page_size: PAGE_SIZE,
    search: search || undefined,
    department_id: department ? Number(department) : undefined,
  } as Partial<ResourceListParams<R>>;
  const list = useResourceList(config.id, params);
  const rows = list.data?.items;
  // A failed background refetch keeps the rows already shown; only a failed first load (no
  // data at all) replaces the table with its error row.
  const listFailed = list.isError && !list.data;

  // The page no longer exists (its last rows were deleted, here or by someone else): show the
  // last page that does. Skipped for placeholder data, which belongs to the previous request.
  const total = list.data?.total;
  if (total !== undefined && !list.isPlaceholderData && total > 0) {
    const lastPage = getPageCount(total, PAGE_SIZE);
    if (page > lastPage) setPage(lastPage);
  }

  // Department, course and teacher names in the cells: wait for them instead of flashing ids.
  const needed = neededLookups(lookups, config.lookups);
  // Names the cells or the department filter need but could not load (a failed refetch that
  // kept its list does not count): the table falls back to ids, so say so instead of failing
  // silently.
  const missingNames = missingLookups(
    lookups,
    config.hasDepartment ? [...config.lookups, 'departments'] : config.lookups,
  );
  const departmentsFailed = config.hasDepartment && missingNames.includes('departments');
  const retryNames = () => missingNames.forEach((name) => lookups.status[name].refetch());

  const [editing, setEditing] = useState<Editing<R>>(null);
  const [deleting, setDeleting] = useState<ResourceEntity<R> | null>(null);
  const remove = useDeleteResource(config.id);
  // After the delete dialog closes, focus goes back to the row's Delete button. When that row
  // is gone, focus would fall to <body>; the search box is the next sensible place.
  const refocusAfterDelete = useRef(false);
  useEffect(() => {
    if (deleting !== null || !refocusAfterDelete.current) return;
    refocusAfterDelete.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) searchRef.current?.focus();
  }, [deleting]);

  const { lookups: names } = lookups;
  const columns = useMemo(
    () => buildColumns(config, names, setEditing, setDeleting),
    [config, names],
  );

  async function confirmDelete() {
    if (!deleting) return;
    try {
      // Resolves after the lists are refetched, so the row is already gone.
      await remove.mutateAsync(config.getId(deleting));
      toast.show({ tone: 'success', title: `${capitalize(config.singular)} deleted` });
    } catch (error) {
      // Already removed by someone else: refresh the table so the row disappears.
      if (isApiError(error, 404)) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.resource.all(config.id) });
      }
      toast.show({
        tone: 'error',
        title: `The ${config.singular} could not be deleted.`,
        message: deleteErrorMessage(error),
      });
    } finally {
      refocusAfterDelete.current = true;
      setDeleting(null);
    }
  }

  const { refetch } = list;
  const retry = useCallback(() => void refetch(), [refetch]);
  const pagination = useMemo(
    () =>
      total !== undefined && !listFailed
        ? {
            page,
            pageSize: PAGE_SIZE,
            total,
            onPageChange: setPage,
            itemLabel: config.plural,
          }
        : undefined,
    [total, listFailed, page, config.plural],
  );

  const filtered = search !== '' || department !== '';
  const departmentOptions = useMemo(
    () => [
      { value: '', label: 'All departments' },
      ...names.departments.map((d) => ({
        value: String(d.department_id),
        label: d.department_name,
      })),
    ],
    [names.departments],
  );

  return (
    <>
      <div className="academic-toolbar">
        <FormField label="Search" labelHidden className="academic-toolbar__search">
          {(field) => (
            <Input
              {...field}
              ref={searchRef}
              type="search"
              leadingIcon="search"
              placeholder={config.searchPlaceholder}
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          )}
        </FormField>
        {config.hasDepartment && (
          <FormField label="Department" labelHidden className="academic-toolbar__department">
            {(field) => (
              <Select
                {...field}
                options={departmentOptions}
                value={departmentId}
                disabled={departmentsFailed}
                aria-describedby={departmentsFailed ? LOOKUP_ERROR_ID : undefined}
                onChange={(event) => onDepartmentChange(event.target.value)}
              />
            )}
          </FormField>
        )}
      </div>

      {missingNames.length > 0 && (
        <div id={LOOKUP_ERROR_ID} className="academic-lookup-error">
          <ErrorState
            title="Some names could not be loaded."
            message={
              departmentsFailed
                ? 'IDs are shown instead of names, and the department filter is unavailable until they load.'
                : 'IDs are shown instead of names until they load.'
            }
            onRetry={retryNames}
          />
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows ?? []}
        getRowKey={config.getId}
        caption={`${config.label}${list.data ? `, page ${page}` : ''}`}
        isLoading={list.isPending || needed.isPending}
        isError={listFailed}
        errorMessage={`The ${config.plural} could not be loaded.`}
        onRetry={retry}
        emptyMessage={emptyMessage(config.plural, filtered)}
        pagination={pagination}
      />

      {(adding || editing) && (
        <RecordFormModal
          config={config}
          record={editing?.record}
          lookups={lookups}
          context={{ departmentId: department }}
          onClose={() => {
            setEditing(null);
            onAddClose();
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={deleting ? `Delete ${config.recordLabel(deleting, names)}?` : ''}
        description={`This removes the ${config.singular} record. This cannot be undone.`}
        confirmLabel="Delete"
        loadingLabel="Deleting…"
        confirmVariant="danger"
        loading={remove.isPending}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

/** The lookup lists in `names` that failed and have nothing to show (each name once). */
function missingLookups(
  { lookups, status }: AcademicLookups,
  names: readonly LookupName[],
): LookupName[] {
  return [...new Set(names)].filter((name) => status[name].isError && lookups[name].length === 0);
}

function buildColumns<R extends TabId, V extends FieldValues>(
  config: TabConfig<R, V>,
  lookups: Lookups,
  onEdit: (editing: Editing<R>) => void,
  onDelete: (record: ResourceEntity<R>) => void,
): Array<DataTableColumn<ResourceEntity<R>>> {
  const cells: Array<DataTableColumn<ResourceEntity<R>>> = config.columns.map((cell) => ({
    key: cell.key,
    header: cell.header,
    width: cell.width,
    nowrap: cell.nowrap,
    render: (row) => cell.value(row, lookups),
  }));
  cells.push({
    key: 'actions',
    header: 'Actions',
    width: '96px',
    render: (row) => (
      <RowActions
        label={config.recordLabel(row, lookups)}
        onEdit={() => onEdit({ record: row })}
        onDelete={() => onDelete(row)}
      />
    ),
  });
  return cells;
}

interface RowActionsProps {
  label: string;
  onEdit: () => void;
  onDelete: () => void;
}

/** Icon-only Edit and Delete buttons of a row (named for screen readers). */
const RowActions = memo(function RowActions({ label, onEdit, onDelete }: RowActionsProps) {
  return (
    <div className="academic-actions">
      <button
        type="button"
        className="academic-actions__button academic-actions__button--edit"
        aria-label={`Edit ${label}`}
        title="Edit"
        onClick={onEdit}
      >
        <Icon name="edit" />
      </button>
      <button
        type="button"
        className="academic-actions__button academic-actions__button--delete"
        aria-label={`Delete ${label}`}
        title="Delete"
        onClick={onDelete}
      >
        <Icon name="trash" />
      </button>
    </div>
  );
});
