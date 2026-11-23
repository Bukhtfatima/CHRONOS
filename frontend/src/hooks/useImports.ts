import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { importsApi } from '@/api';
import type { Id, PageParams } from '@/types';
import { saveBlob } from '@/utils/file';
import { queryKeys } from './queryKeys';

/** Resources an Excel import can change. */
const IMPORTED_RESOURCES = [
  'students',
  'teachers',
  'courses',
  'enrollments',
  'rooms',
  'availability',
] as const;

export function useImportHistory(params?: Partial<PageParams>) {
  return useQuery({
    queryKey: queryKeys.imports.history(params),
    queryFn: ({ signal }) => importsApi.history(params, signal),
    placeholderData: keepPreviousData,
  });
}

/**
 * Uploads and validates a file (multipart/form-data). Nothing is saved yet, so no cache is
 * invalidated. Pass `onProgress` to show upload progress (0–100).
 */
export function useUploadExcel() {
  return useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (percent: number) => void }) =>
      importsApi.uploadExcel(file, { onProgress }),
  });
}

/** Confirms an import: saves the valid rows, then refreshes imported data and history. */
export function useConfirmImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (importId: Id) => importsApi.confirm(importId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.imports.all }),
        ...IMPORTED_RESOURCES.map((name) =>
          queryClient.invalidateQueries({ queryKey: queryKeys.resource.all(name) }),
        ),
      ]);
    },
  });
}

export function useDownloadTemplate() {
  return useMutation({
    mutationFn: () => importsApi.downloadTemplate(),
    onSuccess: (blob) => saveBlob(blob, 'chronos_template.xlsx'),
  });
}
