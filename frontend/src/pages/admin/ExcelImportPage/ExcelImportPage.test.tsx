import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importsApi } from '@/api';
import { apiUrl, setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';
import { EXCEL_MIME_TYPE } from '@/utils/file';
import { TEMPLATE_MISMATCH_MESSAGE } from './importFlow';

const ADMINISTRATOR = 2;
const UPLOAD_URL = apiUrl('/import/excel');

/** Records the upload requests that reach the mock API. */
function watchUploads() {
  const uploads: Request[] = [];
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && request.url === UPLOAD_URL) uploads.push(request);
  });
  return uploads;
}

const xlsx = (name = 'semester6_data.xlsx', content: BlobPart[] = ['workbook']) =>
  new File(content, name, { type: EXCEL_MIME_TYPE });

async function openPage(route = '/admin/import') {
  setMockSession(ADMINISTRATOR);
  renderApp(route);
  await screen.findByRole('heading', { level: 1, name: 'Excel Import' });
}

const fileInput = () => screen.getByLabelText('Choose an Excel file to import') as HTMLInputElement;
const currentStep = () =>
  screen.getByRole('list', { name: 'Import progress' }).querySelector('[aria-current="step"]');
const historyTable = () => screen.getByRole('table', { name: 'Import history' });

afterEach(() => {
  server.events.removeAllListeners();
  vi.restoreAllMocks();
});

describe('ExcelImportPage', () => {
  it('shows the steps, the template sheets, the checks and the empty summary', async () => {
    await openPage();
    expect(
      screen.getByText(
        'Upload academic data in bulk. Every row is validated before anything is saved.',
      ),
    ).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: 'Import progress' }));
    for (const title of ['Download template', 'Upload file', 'Validate', 'Confirm import']) {
      expect(steps.getByText(title)).toBeInTheDocument();
    }
    expect(currentStep()).toHaveTextContent('Download template');

    expect(screen.getByRole('heading', { name: '1 · Download the template' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Course Code, Course Title, Department, Semester (optional: Teacher ID, Weekly Sessions, Needs Lab)',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Teacher ID, Name, Department, Designation, Email'),
    ).toBeInTheDocument();
    expect(screen.getByText('Teacher ID, Day, Start Time, End Time')).toBeInTheDocument();
    expect(screen.getByText('Classrooms')).toBeInTheDocument();
    expect(screen.getByText('Course codes and teacher IDs already exist')).toBeInTheDocument();
    expect(screen.getByText('.xlsx only · up to 10 MB · must follow the template')).toBeVisible();
    expect(screen.getByText('Upload a file to see the validation summary.')).toBeInTheDocument();
    expect(fileInput()).toHaveAttribute('type', 'file');
    expect(fileInput().accept).toContain('.xlsx');
  });

  it('lists the seeded import history with coloured statuses', async () => {
    await openPage();
    const table = historyTable();
    await within(table).findByText('semester6_data.xlsx');
    for (const file of ['teachers_update.xlsx', 'rooms_2026.xlsx', 'students_batch2.xlsx']) {
      expect(within(table).getByText(file)).toBeInTheDocument();
    }
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 4);
    expect(within(table).getByText('Needs fixes')).toHaveClass('xi-status--needs-fixes');
    expect(within(table).getAllByText('Completed')).toHaveLength(2);
    expect(within(table).getByText('Rejected')).toHaveClass('xi-status--rejected');
    expect(within(table).getAllByText('Admin Office').length).toBe(4);
    expect(screen.getByText('Showing 1–4 of 4 imports')).toBeInTheDocument();
  });

  it.each([
    ['a .csv file', new File(['a,b'], 'students.csv', { type: 'text/csv' })],
    ['an old .xls file', new File(['x'], 'students.xls', { type: 'application/vnd.ms-excel' })],
    ['an image renamed to .xlsx', new File(['png'], 'photo.xlsx', { type: 'image/png' })],
  ])('rejects %s before upload without sending a request', async (_, file) => {
    const user = userEvent.setup({ applyAccept: false });
    const uploads = watchUploads();
    await openPage();

    await user.upload(fileInput(), file);

    expect(await screen.findByText('Only .xlsx files are accepted.')).toBeInTheDocument();
    expect(screen.getByText('This file cannot be uploaded.')).toBeInTheDocument();
    expect(uploads).toHaveLength(0);
    expect(screen.getByText('Upload a file to see the validation summary.')).toBeInTheDocument();
    expect(currentStep()).toHaveTextContent('Upload file');
  });

  it('rejects a file larger than 10 MB without sending a request', async () => {
    const user = userEvent.setup();
    const uploads = watchUploads();
    await openPage();
    const big = xlsx('big.xlsx', ['x']);
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });

    await user.upload(fileInput(), big);

    expect(await screen.findByText('The file is larger than 10 MB.')).toBeInTheDocument();
    expect(uploads).toHaveLength(0);
  });

  it('rejects an empty .xlsx file without sending a request', async () => {
    const user = userEvent.setup();
    const uploads = watchUploads();
    await openPage();

    await user.upload(fileInput(), xlsx('empty.xlsx', []));

    expect(await screen.findByText('The file is empty.')).toBeInTheDocument();
    expect(uploads).toHaveLength(0);
  });

  it('uploads a valid workbook as multipart and shows the validation summary', async () => {
    const user = userEvent.setup();
    const uploads = watchUploads();
    await openPage();

    await user.upload(fileInput(), xlsx());

    expect(await screen.findByText('Import 95 valid rows')).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]?.headers.get('content-type')).toMatch(/^multipart\/form-data/);

    const counts = within(screen.getByRole('group', { name: 'Row counts' }));
    expect(counts.getByText('100')).toBeInTheDocument();
    expect(counts.getByText('95')).toBeInTheDocument();
    expect(counts.getByText('5')).toBeInTheDocument();
    expect(counts.getByText('Total rows')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '95 of 100 rows are valid' })).toBeInTheDocument();

    const fixes = within(screen.getByRole('table', { name: 'Rows to fix' }));
    expect(fixes.getAllByRole('row')).toHaveLength(1 + 5);
    expect(fixes.getByText('CS-399 does not exist in Courses')).toBeInTheDocument();
    expect(fixes.getByText('Use HH:MM format (found 8.30)')).toBeInTheDocument();
    expect(fixes.getByText('Duplicate of row 12')).toBeInTheDocument();
    expect(screen.getByText('The 5 invalid rows are skipped and never saved.')).toBeInTheDocument();

    expect(screen.getByText('Uploaded · 6 sheets read')).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
    expect(screen.getByText('File checked')).toBeInTheDocument();
    expect(currentStep()).toHaveTextContent('Confirm import');
    expect(screen.getByText('Validate').closest('li')).toHaveClass('step--done');
  });

  it('shows the upload progress and blocks a second upload meanwhile', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Holds the request, then falls through to the normal mock handler.
    server.use(
      http.post(UPLOAD_URL, async () => {
        await gate;
      }),
    );
    const uploads = watchUploads();
    await openPage();

    await user.upload(fileInput(), xlsx());

    const bar = await screen.findByRole('progressbar', { name: 'Upload progress' });
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(0);
    expect(screen.getByText(/^Uploading semester6_data\.xlsx… \d+%$/)).toBeInTheDocument();
    // aria-disabled (not disabled) so the keyboard focus stays on the control.
    expect(fileInput()).toHaveAttribute('aria-disabled', 'true');
    expect(fileInput()).toHaveFocus();
    expect(screen.getByTestId('excel-drop-zone')).toHaveClass('xi-drop--disabled');
    expect(screen.getByText('Uploading semester6_data.xlsx…')).toBeInTheDocument();
    expect(currentStep()).toHaveTextContent('Upload file');

    fireEvent.drop(screen.getByTestId('excel-drop-zone'), {
      dataTransfer: { files: [xlsx('second.xlsx')] },
    });
    await user.upload(fileInput(), xlsx('third.xlsx'));
    expect(uploads).toHaveLength(1);
    expect(screen.getByText(/^Uploading semester6_data\.xlsx… \d+%$/)).toBeInTheDocument();

    release();
    expect(await screen.findByText('Import 95 valid rows')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(fileInput()).not.toHaveAttribute('aria-disabled');
  });

  it('shows the percentage reported by the upload', async () => {
    const user = userEvent.setup();
    let finish: (result: Awaited<ReturnType<typeof importsApi.uploadExcel>>) => void = () =>
      undefined;
    const spy = vi.spyOn(importsApi, 'uploadExcel').mockImplementation((_file, options) => {
      options?.onProgress?.(45);
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    await openPage();

    await user.upload(fileInput(), xlsx());

    const bar = await screen.findByRole('progressbar', { name: 'Upload progress' });
    expect(bar).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getByText('Uploading semester6_data.xlsx… 45%')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);

    finish({
      import_id: 99,
      file_name: 'semester6_data.xlsx',
      total_rows: 3,
      valid_rows: 3,
      invalid_rows: 0,
      errors: [],
    });
    expect(await screen.findByText('All rows are valid.')).toBeInTheDocument();
    expect(screen.getByText('Ready to import')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Rows to fix' })).not.toBeInTheDocument();
    expect(screen.queryByText(/invalid rows? (is|are) skipped/)).not.toBeInTheDocument();
  });

  it('blocks a new file while the valid rows are being imported', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(apiUrl('/import/excel/:id/confirm'), async () => {
        await gate;
      }),
    );
    const uploads = watchUploads();
    await openPage();
    await user.upload(fileInput(), xlsx());
    await user.click(await screen.findByRole('button', { name: 'Import 95 valid rows' }));

    expect(await screen.findByText('Importing…')).toBeInTheDocument();
    expect(fileInput()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.drop(screen.getByTestId('excel-drop-zone'), {
      dataTransfer: { files: [xlsx('other.xlsx')] },
    });
    expect(uploads).toHaveLength(1);

    release();
    expect(await screen.findByRole('button', { name: 'Imported' })).toBeDisabled();
    expect(
      within(screen.getByRole('region', { name: '2 · Upload your file' })).getByText('Imported'),
    ).toBeInTheDocument();
    expect(fileInput()).not.toHaveAttribute('aria-disabled');
  });

  it('shows the template mismatch message when columns are missing', async () => {
    const user = userEvent.setup();
    await openPage();

    await user.upload(fileInput(), xlsx('missing_columns.xlsx'));

    expect((await screen.findAllByText(TEMPLATE_MISMATCH_MESSAGE)).length).toBeGreaterThan(0);
    expect(screen.getByText('The file could not be uploaded.')).toBeInTheDocument();
    expect(screen.getByText('Upload failed')).toBeInTheDocument();
    const uploadCard = within(screen.getByRole('region', { name: '2 · Upload your file' }));
    expect(uploadCard.getByText('Rejected')).toBeInTheDocument();
    expect(uploadCard.getByText('Not imported')).toBeInTheDocument();
    expect(screen.getByText('Upload a file to see the validation summary.')).toBeInTheDocument();
  });

  it('never shows raw server errors', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(UPLOAD_URL, () =>
        HttpResponse.json({ detail: 'Traceback (most recent call last)' }, { status: 500 }),
      ),
    );
    await openPage();

    await user.upload(fileInput(), xlsx());

    expect(
      (await screen.findAllByText('Something went wrong. Please try again.')).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/Traceback/)).not.toBeInTheDocument();
  });

  it('imports the valid rows and adds a row to the history', async () => {
    const user = userEvent.setup();
    await openPage();
    await within(historyTable()).findByText('semester6_data.xlsx');

    await user.upload(fileInput(), xlsx('semester7_data.xlsx'));
    await user.click(await screen.findByRole('button', { name: 'Import 95 valid rows' }));

    expect(await screen.findByText('95 rows imported')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Imported' })).toBeDisabled();
    expect(screen.getByText('95 rows imported.')).toBeInTheDocument();
    expect(await within(historyTable()).findByText('semester7_data.xlsx')).toBeInTheDocument();
    expect(within(historyTable()).getAllByRole('row')).toHaveLength(1 + 5);
    expect(within(historyTable()).getByText(/^Today · \d{2}:\d{2}$/)).toBeInTheDocument();
    const steps = screen.getByRole('list', { name: 'Import progress' });
    expect(steps.querySelectorAll('.step--done')).toHaveLength(4);
    expect(currentStep()).toBeNull();
  });

  it('shows a generic error when the import cannot be confirmed', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/import/excel/:id/confirm'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 404 }),
      ),
    );
    await openPage();

    await user.upload(fileInput(), xlsx());
    await user.click(await screen.findByRole('button', { name: 'Import 95 valid rows' }));

    expect(await screen.findByText('Import failed')).toBeInTheDocument();
    expect(
      screen.getByText('This upload is no longer available. Upload the file again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import 95 valid rows' })).toBeEnabled();
  });

  it('resets the summary and opens the picker for a corrected file', async () => {
    const user = userEvent.setup();
    await openPage();
    await user.upload(fileInput(), xlsx());
    await screen.findByText('Import 95 valid rows');
    const click = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);

    await user.click(screen.getByRole('button', { name: 'Upload corrected file' }));

    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Upload a file to see the validation summary.')).toBeInTheDocument();
    expect(screen.queryByText('Uploaded · 6 sheets read')).not.toBeInTheDocument();
    expect(currentStep()).toHaveTextContent('Upload file');
  });

  it('accepts a dropped workbook and rejects a dropped non-xlsx file', async () => {
    const uploads = watchUploads();
    await openPage();
    const zone = screen.getByTestId('excel-drop-zone');

    fireEvent.dragOver(zone, { dataTransfer: { files: [], dropEffect: 'none' } });
    expect(zone).toHaveClass('xi-drop--dragging');
    fireEvent.drop(zone, {
      dataTransfer: { files: [new File(['a,b'], 'students.csv', { type: 'text/csv' })] },
    });
    expect(zone).not.toHaveClass('xi-drop--dragging');
    expect(await screen.findByText('Only .xlsx files are accepted.')).toBeInTheDocument();
    expect(uploads).toHaveLength(0);

    fireEvent.drop(zone, { dataTransfer: { files: [xlsx('a.xlsx'), xlsx('b.xlsx')] } });
    expect(await screen.findByText('Choose one file at a time.')).toBeInTheDocument();
    expect(uploads).toHaveLength(0);

    fireEvent.drop(zone, { dataTransfer: { files: [xlsx()] } });
    expect(await screen.findByText('Import 95 valid rows')).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
  });

  it('opens the file picker from the keyboard', async () => {
    const user = userEvent.setup();
    await openPage();
    const input = fileInput();
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);

    input.focus();
    expect(input).toHaveFocus();
    expect(input).toHaveAccessibleDescription(
      '.xlsx only · up to 10 MB · must follow the template',
    );
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('downloads the template and moves to step 2', async () => {
    const createObjectURL = vi.fn(() => 'blob:chronos-test');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = userEvent.setup();
    await openPage();

    await user.click(screen.getByRole('button', { name: 'Download chronos_template.xlsx' }));

    expect(await screen.findByText('Template downloaded')).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(currentStep()).toHaveTextContent('Upload file');
  });

  it('shows an error toast when the template download fails', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(apiUrl('/import/template'), () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    );
    await openPage();

    await user.click(screen.getByRole('button', { name: 'Download chronos_template.xlsx' }));

    expect(await screen.findByText('Template download failed')).toBeInTheDocument();
    expect(currentStep()).toHaveTextContent('Download template');
  });

  it('shows an error for the history and retries it', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(
        apiUrl('/import/history'),
        () => HttpResponse.json({ detail: 'boom' }, { status: 500 }),
        { once: true },
      ),
    );
    await openPage();

    expect(await screen.findByText('The import history could not be loaded.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await within(historyTable()).findByText('rooms_2026.xlsx')).toBeInTheDocument();
  });

  it('shows the empty history state', async () => {
    server.use(
      http.get(apiUrl('/import/history'), () =>
        HttpResponse.json({ items: [], total: 0, page: 1, page_size: 10 }),
      ),
    );
    await openPage();
    expect(await screen.findByText('No files have been imported yet.')).toBeInTheDocument();
  });

  it('scrolls to the history when opened from the Academic Data banner', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoView,
    });
    try {
      await openPage('/admin/import#import-history');
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
      expect(scrollIntoView.mock.contexts[0]).toHaveAttribute('id', 'import-history');
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });
});
