import { useCallback, useMemo, useReducer, useRef } from 'react';
import { Card } from '@/components/Card/Card';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { StepIndicator } from '@/components/StepIndicator/StepIndicator';
import { useToast } from '@/components/Toast/useToast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useConfirmImport, useDownloadTemplate, useUploadExcel } from '@/hooks/useImports';
import { errorMessage } from '@/utils/errors';
import { validateExcelFile } from '@/utils/file';
import { ImportHistoryCard } from './ImportHistoryCard';
import { TemplateCard } from './TemplateCard';
import { UploadCard } from './UploadCard';
import { ValidationSummaryCard } from './ValidationSummaryCard';
import {
  confirmErrorMessage,
  importFlowReducer,
  importSteps,
  initialImportFlowState,
  pluralRows,
  uploadErrorMessage,
} from './importFlow';
import './ExcelImportPage.css';

/**
 * Excel Import (FR-14 – FR-22, excel() in docs/chronos.html): download the template, upload
 * a workbook (pre-checked: .xlsx only, max 10 MB), review the validation summary and save
 * only the valid rows. The server validates the file again (NFR-18).
 */
export function ExcelImportPage() {
  useDocumentTitle('Excel Import');
  const toast = useToast();
  const [state, dispatch] = useReducer(importFlowReducer, initialImportFlowState);
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadCounter = useRef(0);

  const download = useDownloadTemplate();
  const upload = useUploadExcel();
  const confirm = useConfirmImport();
  const { mutate: runDownload } = download;
  const { mutate: runUpload } = upload;
  const { mutate: runConfirm } = confirm;

  const handleDownload = useCallback(
    () =>
      runDownload(undefined, {
        onSuccess: () => {
          dispatch({ type: 'templateDownloaded' });
          toast.show({ tone: 'success', title: 'Template downloaded' });
        },
        onError: (error) =>
          toast.show({
            tone: 'error',
            title: 'Template download failed',
            message: errorMessage(error),
          }),
      }),
    [runDownload, toast],
  );

  const busy = state.phase === 'uploading';
  const importing = confirm.isPending;

  const handleFile = useCallback(
    (file: File) => {
      if (busy || importing) return;
      // Check before upload: nothing is sent when the file is not acceptable.
      const problem = validateExcelFile(file);
      if (problem) {
        dispatch({ type: 'fileRejected', fileName: file.name, message: problem });
        return;
      }
      uploadCounter.current += 1;
      const uploadId = uploadCounter.current;
      dispatch({ type: 'uploadStarted', fileName: file.name, uploadId });
      runUpload(
        {
          file,
          onProgress: (percent) => dispatch({ type: 'uploadProgress', uploadId, percent }),
        },
        {
          onSuccess: (result) => {
            dispatch({ type: 'uploadSucceeded', uploadId, result });
            toast.show({
              tone: result.invalid_rows > 0 ? 'info' : 'success',
              title: 'File checked',
              message:
                result.invalid_rows > 0
                  ? `${pluralRows(result.valid_rows)} can be imported, ${pluralRows(result.invalid_rows)} need fixes.`
                  : 'Every row is valid.',
            });
          },
          onError: (error) => {
            const message = uploadErrorMessage(error);
            dispatch({ type: 'uploadFailed', uploadId, message });
            toast.show({ tone: 'error', title: 'Upload failed', message });
          },
        },
      );
    },
    [busy, importing, runUpload, toast],
  );

  const handleSelectionError = useCallback(
    (message: string) => dispatch({ type: 'fileRejected', fileName: null, message }),
    [],
  );

  const result = state.result;
  const handleImport = useCallback(() => {
    if (!result || state.phase !== 'validated') return;
    const importId = result.import_id;
    runConfirm(importId, {
      onSuccess: () => {
        dispatch({ type: 'importConfirmed', importId });
        toast.show({ tone: 'success', title: `${pluralRows(result.valid_rows)} imported` });
      },
      onError: (error) =>
        toast.show({
          tone: 'error',
          title: 'Import failed',
          message: confirmErrorMessage(error),
        }),
    });
  }, [result, state.phase, runConfirm, toast]);

  const handleUploadCorrected = useCallback(() => {
    dispatch({ type: 'reset' });
    inputRef.current?.click();
  }, []);

  const steps = useMemo(
    () => importSteps({ phase: state.phase, started: state.started }),
    [state.phase, state.started],
  );

  return (
    <div className="xi-page">
      <PageHeader
        title="Excel Import"
        subtitle="Upload academic data in bulk. Every row is validated before anything is saved."
      />
      <Card as="div" padding="sm">
        <StepIndicator steps={steps} label="Import progress" />
      </Card>

      <div className="xi-page__grid">
        <TemplateCard isDownloading={download.isPending} onDownload={handleDownload} />
        <div className="xi-page__column">
          <UploadCard
            state={state}
            inputRef={inputRef}
            locked={importing}
            onFile={handleFile}
            onSelectionError={handleSelectionError}
          />
          <ValidationSummaryCard
            phase={state.phase}
            result={result}
            isImporting={importing}
            onImport={handleImport}
            onUploadCorrected={handleUploadCorrected}
          />
        </div>
      </div>

      <ImportHistoryCard />
    </div>
  );
}
