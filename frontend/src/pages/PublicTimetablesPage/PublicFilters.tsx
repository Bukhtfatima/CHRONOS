import { memo, useId, useMemo } from 'react';
import { Card } from '@/components/Card/Card';
import { FormField } from '@/components/FormField/FormField';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { Select } from '@/components/Select/Select';
import type { Department, PublicTimetableParams, TimetableType } from '@/types';
import { TIMETABLE_TYPE_LABELS } from '@/utils/labels';
import { SEMESTER_OPTIONS } from './publicTimetableUtils';

const TYPE_OPTIONS = (['CLASS', 'EXAMINATION'] as const).map((value) => ({
  value,
  label: TIMETABLE_TYPE_LABELS[value],
}));

interface PublicFiltersProps {
  departments: readonly Department[];
  /** Current selection, or undefined while the index loads. */
  selection: PublicTimetableParams | undefined;
  onChange: (selection: PublicTimetableParams) => void;
  /** True while the departments load: the filters are disabled and say "Loading…". */
  isLoading?: boolean;
}

/** Department, semester and timetable type filters (the first card of publicView()). */
export const PublicFilters = memo(function PublicFilters({
  departments,
  selection,
  onChange,
  isLoading = false,
}: PublicFiltersProps) {
  const typeLabelId = useId();
  const departmentOptions = useMemo(
    () => departments.map((d) => ({ value: String(d.department_id), label: d.department_name })),
    [departments],
  );
  const off = isLoading || !selection;
  // Without a selection the selects show a placeholder: "Loading…" or, when the index
  // lists no departments at all, "None available".
  const placeholder = selection ? undefined : isLoading ? 'Loading…' : 'None available';

  return (
    <Card className="pub-filters" aria-label="Filters">
      <FormField label="Department" className="pub-filters__field">
        {(field) => (
          <Select
            {...field}
            options={departmentOptions}
            placeholder={placeholder}
            value={selection ? String(selection.department_id) : ''}
            disabled={off}
            onChange={(event) => {
              if (selection) {
                onChange({ ...selection, department_id: Number(event.target.value) });
              }
            }}
          />
        )}
      </FormField>
      <FormField label="Semester" className="pub-filters__field">
        {(field) => (
          <Select
            {...field}
            options={SEMESTER_OPTIONS}
            placeholder={placeholder}
            value={selection ? String(selection.semester) : ''}
            disabled={off}
            onChange={(event) => {
              if (selection) onChange({ ...selection, semester: Number(event.target.value) });
            }}
          />
        )}
      </FormField>
      <div className="field pub-filters__field">
        <span id={typeLabelId} className="field__label">
          Timetable type
        </span>
        <SegmentedControl<TimetableType>
          labelledBy={typeLabelId}
          options={TYPE_OPTIONS}
          value={selection?.timetable_type ?? 'CLASS'}
          disabled={off}
          onChange={(timetable_type) => {
            if (selection) onChange({ ...selection, timetable_type });
          }}
        />
      </div>
    </Card>
  );
});
