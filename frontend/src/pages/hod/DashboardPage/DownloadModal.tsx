import { useMemo, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { FormField } from '@/components/FormField/FormField';
import { Modal } from '@/components/Modal/Modal';
import { Select, type SelectOption } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import { useExportTimetable } from '@/hooks/useTimetables';
import type { ExportFormat, Timetable } from '@/types';
import { errorMessage } from '@/utils/errors';
import { TIMETABLE_STATUS_LABELS } from '@/utils/labels';
import { timetableName } from '@/utils/timetables';
import { byNewest, exportFileName } from './dashboardData';

const FORMAT_LABELS: Record<ExportFormat, string> = { xlsx: 'Excel', pdf: 'PDF' };

interface DownloadModalProps {
  open: boolean;
  /** Version selected when the dialog opens (the latest published one). */
  timetable: Timetable;
  /** Every version that can be chosen instead (FR-59). Defaults to `timetable` only. */
  versions?: readonly Timetable[];
  onClose: () => void;
}

/** "Published to teachers and students" or the status of an unpublished version. */
function statusText(timetable: Timetable): string {
  return timetable.status === 'PUBLISHED'
    ? 'Published to teachers and students'
    : TIMETABLE_STATUS_LABELS[timetable.status];
}

/** Lets the Department Head download a timetable version as Excel or PDF. */
export function DownloadModal({ open, timetable, versions, onClose }: DownloadModalProps) {
  const toast = useToast();
  const exportTimetable = useExportTimetable();
  const [chosenId, setChosenId] = useState(timetable.timetable_id);

  const choices = useMemo(() => {
    const list = [...(versions ?? [])];
    if (!list.some((t) => t.timetable_id === timetable.timetable_id)) list.push(timetable);
    return list.sort(byNewest);
  }, [versions, timetable]);
  const options = useMemo<SelectOption[]>(
    () =>
      choices.map((t) => ({
        value: String(t.timetable_id),
        label: `${timetableName(t)} · Semester ${t.semester} · ${TIMETABLE_STATUS_LABELS[t.status]}`,
      })),
    [choices],
  );
  const selected = choices.find((t) => t.timetable_id === chosenId) ?? timetable;
  const name = timetableName(selected);
  const busyFormat = exportTimetable.isPending ? exportTimetable.variables?.format : undefined;

  const download = (format: ExportFormat) => {
    exportTimetable.mutate(
      {
        id: selected.timetable_id,
        format,
        fileName: exportFileName(selected, format),
      },
      {
        onSuccess: () => {
          toast.show({
            tone: 'success',
            title: 'Download started',
            message: `${name} (${FORMAT_LABELS[format]})`,
          });
          onClose();
        },
        onError: (error) => {
          toast.show({
            tone: 'error',
            title: 'The download could not be started.',
            message: errorMessage(error),
          });
        },
      },
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Download timetable"
      description={`${name} · Semester ${selected.semester} · ${statusText(selected)}`}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      {choices.length > 1 && (
        <FormField label="Timetable version">
          {(field) => (
            <Select
              {...field}
              options={options}
              value={String(selected.timetable_id)}
              disabled={exportTimetable.isPending}
              onChange={(event) => setChosenId(Number(event.target.value))}
            />
          )}
        </FormField>
      )}
      <div className="dash-download">
        {(['xlsx', 'pdf'] as const).map((format) => (
          <Button
            key={format}
            icon="down"
            loading={busyFormat === format}
            loadingText="Preparing…"
            disabled={exportTimetable.isPending && busyFormat !== format}
            onClick={() => download(format)}
          >
            {FORMAT_LABELS[format]}
          </Button>
        ))}
      </div>
    </Modal>
  );
}
