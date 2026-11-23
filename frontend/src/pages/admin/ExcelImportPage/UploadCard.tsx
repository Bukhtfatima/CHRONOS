import {
  useId,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from 'react';
import { Card } from '@/components/Card/Card';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { Icon } from '@/components/Icon/Icon';
import { Pill } from '@/components/Pill/Pill';
import { IMPORT_SHEETS } from '@/types';
import { cn } from '@/utils/cn';
import { EXCEL_ACCEPT } from '@/utils/file';
import { ONE_FILE_MESSAGE, uploadProgressText, type ImportFlowState } from './importFlow';

export interface UploadCardProps {
  state: ImportFlowState;
  /** Shared with "Upload corrected file", which opens the same picker. */
  inputRef: RefObject<HTMLInputElement>;
  /** True while the valid rows are being imported: no new file may be chosen meanwhile. */
  locked?: boolean;
  onFile: (file: File) => void;
  /** Called when a selection cannot be used at all (e.g. several files dropped). */
  onSelectionError: (message: string) => void;
}

/** Right card: "2 · Upload your file" with the drop zone, upload progress and the file row. */
export function UploadCard({
  state,
  inputRef,
  locked = false,
  onFile,
  onSelectionError,
}: UploadCardProps) {
  const [dragging, setDragging] = useState(false);
  const titleId = useId();
  const hintId = useId();
  const errorId = useId();
  const busy = state.phase === 'uploading';
  // Only one file at a time: no new file while uploading or while the import is saved.
  const disabled = busy || locked;
  const errorText = state.phase === 'invalid' || state.phase === 'rejected' ? state.error : null;
  const showError = errorText !== null;

  const takeFiles = (files: FileList | null) => {
    if (disabled) return;
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      onSelectionError(ONE_FILE_MESSAGE);
      return;
    }
    const file = files[0];
    if (file) onFile(file);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    takeFiles(event.target.files);
    // Clear the value so choosing the same (corrected) file again still fires a change.
    event.target.value = '';
  };

  // aria-disabled instead of disabled keeps the focus on the control during an upload;
  // cancelling the click stops the picker from opening (label clicks reach the input too).
  const handleClick = (event: MouseEvent<HTMLInputElement>) => {
    if (disabled) event.preventDefault();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Space opens a file input natively; make Enter do the same in every browser.
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.click();
    }
  };

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
    if (!disabled && !dragging) setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLLabelElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    takeFiles(event.dataTransfer.files);
  };

  const describedBy = cn(hintId, showError && errorId);

  return (
    <Card title="2 · Upload your file">
      <label
        className={cn(
          'xi-drop',
          dragging && 'xi-drop--dragging',
          disabled && 'xi-drop--disabled',
          showError && 'xi-drop--error',
        )}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        data-testid="excel-drop-zone"
      >
        <input
          ref={inputRef}
          type="file"
          accept={EXCEL_ACCEPT}
          className="xi-drop__input"
          aria-labelledby={titleId}
          aria-describedby={describedBy}
          aria-disabled={disabled || undefined}
          onClick={handleClick}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
        />
        <span className="xi-drop__icon">
          <Icon name="up" />
        </span>
        <b className="xi-drop__title" id={titleId}>
          Choose an Excel file to import
        </b>
        <span className="xi-drop__hint" id={hintId}>
          .xlsx only · up to 10 MB · must follow the template
        </span>
      </label>

      {showError && (
        <div id={errorId} className="xi-upload__error">
          <ErrorState
            title={
              state.phase === 'invalid'
                ? 'This file cannot be uploaded.'
                : 'The file could not be uploaded.'
            }
            message={errorText}
          />
        </div>
      )}

      <p className="sr-only" role="status">
        {busy && state.fileName !== null ? `Uploading ${state.fileName}…` : ''}
      </p>

      {busy && state.fileName !== null && (
        <div className="xi-progress-block">
          <p className="xi-progress-block__text">
            {uploadProgressText(state.fileName, state.progress)}
          </p>
          <div
            className="xi-bar xi-bar--upload"
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={state.progress}
          >
            <div className="xi-bar__fill" style={{ width: `${state.progress}%` }} />
          </div>
        </div>
      )}

      {(state.phase === 'validated' || state.phase === 'imported') && state.result && (
        <FileRow
          fileName={state.result.file_name}
          detail={`Uploaded · ${IMPORT_SHEETS.length} sheets read`}
          tone={state.phase === 'imported' || state.result.invalid_rows === 0 ? 'green' : 'amber'}
          status={
            state.phase === 'imported'
              ? 'Imported'
              : state.result.invalid_rows > 0
                ? 'Needs attention'
                : 'Ready to import'
          }
        />
      )}

      {state.phase === 'rejected' && state.fileName !== null && (
        <FileRow fileName={state.fileName} detail="Not imported" tone="red" status="Rejected" />
      )}
    </Card>
  );
}

interface FileRowProps {
  fileName: string;
  detail: string;
  tone: 'amber' | 'green' | 'red';
  status: string;
}

/** Uploaded file (.list-item in the design). */
function FileRow({ fileName, detail, tone, status }: FileRowProps) {
  return (
    <div className="xi-file">
      <Icon
        name="file"
        className={cn('xi-file__icon', tone === 'red' && 'xi-file__icon--rejected')}
      />
      <div className="xi-file__text">
        <b className="xi-file__name">{fileName}</b>
        <span className="xi-file__detail">{detail}</span>
      </div>
      <Pill tone={tone} className="xi-file__pill">
        {status}
      </Pill>
    </div>
  );
}
