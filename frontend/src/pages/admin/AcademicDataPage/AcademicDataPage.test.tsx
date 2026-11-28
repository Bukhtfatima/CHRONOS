import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HttpResponse, delay, http } from 'msw';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthProvider } from '@/components/AuthProvider/AuthProvider';
import { ToastProvider } from '@/components/Toast/Toast';
import { apiUrl, getDb, setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { AppRoutes } from '@/routes/AppRoutes';
import { renderApp } from '@/test/utils';
import { SAVE_NOT_FOUND_MESSAGE } from './academicUtils';
import {
  CAPACITY_NUMBER_MESSAGE,
  CAPACITY_RANGE_MESSAGE,
  DUPLICATE_MESSAGES,
  END_TIME_AFTER_START_MESSAGE,
} from './schemas';

const ADMIN = 2;
const PAGE = '/admin/academic-data';

afterEach(() => {
  server.events.removeAllListeners();
});

/** Records the GET requests made to a list endpoint (e.g. "/students"). */
function recordGets(path: string) {
  const urls: URL[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname.endsWith(path)) urls.push(url);
  });
  return urls;
}

async function openPage(query = '') {
  setMockSession(ADMIN);
  const user = userEvent.setup();
  renderApp(`${PAGE}${query}`);
  await screen.findByRole('heading', { level: 1, name: 'Academic Data' });
  return user;
}

async function openStudents() {
  const user = await openPage();
  await screen.findByRole('cell', { name: 'Ayesha Siddiqui' });
  return user;
}

const table = () => screen.getByRole('table');
const columnHeaders = () =>
  within(table())
    .getAllByRole('columnheader')
    .map((th) => th.textContent);
const tab = (name: RegExp) => screen.getByRole('tab', { name });
const searchBox = () => screen.getByRole('searchbox', { name: 'Search' });

/** Shows the current ?query so tests can check the URL (the shared probe shows the path). */
function SearchProbe() {
  const location = useLocation();
  return <output data-testid="search">{location.search}</output>;
}

describe('AcademicDataPage – overview', () => {
  it('shows the last-import banner and the eight tabs with their counts', async () => {
    await openStudents();
    expect(
      screen.getByText('Everything CHRONOS needs to build a valid timetable.'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Last import:')).toBeInTheDocument();
    expect(
      // The day part depends on today's date ("Mon", "Last Mon", "16 Nov 2026"); the time does not.
      screen.getByText(/^semester6_data\.xlsx · 95 of 100 rows saved · .+ 09:15$/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View import history' })).toHaveAttribute(
      'href',
      '/admin/import#import-history',
    );
    expect(screen.getByRole('link', { name: 'Import from Excel' })).toHaveAttribute(
      'href',
      '/admin/import',
    );

    const availability = getDb().availability.length;
    const expected = [
      `Students 120`,
      `Teachers 6`,
      `Courses 6`,
      `Enrollments 720`,
      `Departments 3`,
      `Sessions 2`,
      `Rooms 6`,
      `Availability ${availability}`,
    ];
    await waitFor(() =>
      expect(screen.getAllByRole('tab').map((t) => t.textContent?.replace(/\s+/g, ' '))).toEqual(
        expected,
      ),
    );
    expect(tab(/Students/)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName(/Students/);
  });

  it('says so when there has been no import yet', async () => {
    server.use(
      http.get(apiUrl('/import/history'), () =>
        HttpResponse.json({ items: [], total: 0, page: 1, page_size: 1 }),
      ),
    );
    await openStudents();
    expect(await screen.findByText('No imports yet.')).toBeInTheDocument();
  });

  it('keeps working when the import history fails', async () => {
    server.use(
      http.get(apiUrl('/import/history'), () =>
        HttpResponse.json({ detail: 'db down' }, { status: 500 }),
      ),
    );
    await openStudents();
    expect(screen.queryByText('Last import:')).not.toBeInTheDocument();
    expect(screen.queryByText(/db down/)).not.toBeInTheDocument();
  });

  it('lists the first students with the design columns', async () => {
    await openStudents();
    expect(columnHeaders()).toEqual([
      'Student ID',
      'Roll Number',
      'Name',
      'Department',
      'Semester',
      'Actions',
    ]);
    for (const name of [
      'Ayesha Siddiqui',
      'Hamza Khoso',
      'Mehwish Jatoi',
      'Bilal Panhwar',
      'Zainab Mangi',
    ]) {
      expect(screen.getByRole('cell', { name })).toBeInTheDocument();
    }
    const firstRow = screen.getByRole('row', { name: /S-0001/ });
    expect(within(firstRow).getByText('2023-SE-001')).toBeInTheDocument();
    expect(within(firstRow).getByText('Software Engineering')).toBeInTheDocument();
    expect(within(firstRow).getByText('Semester 6')).toBeInTheDocument();
    expect(
      within(firstRow).getByRole('button', { name: 'Edit Ayesha Siddiqui' }),
    ).toBeInTheDocument();
    expect(
      within(firstRow).getByRole('button', { name: 'Delete Ayesha Siddiqui' }),
    ).toBeInTheDocument();
    // 10 rows per page + the header row.
    expect(within(table()).getAllByRole('row')).toHaveLength(11);
    expect(screen.getByText('Showing 1–10 of 120 students')).toBeInTheDocument();
  });

  it('pages through the students on the server', async () => {
    const user = await openStudents();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Showing 11–20 of 120 students')).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: 'S-0011' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'Ayesha Siddiqui' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Showing 1–10 of 120 students')).toBeInTheDocument();
  });

  it('shows an error with a retry when the students cannot be loaded', async () => {
    server.use(
      http.get(apiUrl('/students'), () =>
        HttpResponse.json(
          { detail: 'Traceback: relation "students" does not exist' },
          { status: 500 },
        ),
      ),
    );
    await openPage();
    expect(await screen.findByText('The students could not be loaded.')).toBeInTheDocument();
    expect(within(table()).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/Traceback/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  });
});

describe('AcademicDataPage – search and filter', () => {
  it('debounces the search: one request 300 ms after the last key press', async () => {
    const user = await openStudents();
    const gets = recordGets('/students');
    const searches = () => gets.filter((url) => url.searchParams.has('search'));

    await user.type(searchBox(), 'Ayesha');
    // Typing is faster than the 300 ms delay, so nothing has been sent yet.
    expect(searches()).toHaveLength(0);

    expect(await screen.findByText('Showing 1–10 of 10 students')).toBeInTheDocument();
    expect(searches()).toHaveLength(1);
    expect(searches()[0]?.searchParams.get('search')).toBe('Ayesha');
    expect(searches()[0]?.searchParams.get('page')).toBe('1');
    expect(screen.queryByRole('cell', { name: 'Hamza Khoso' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: 'Ayesha Siddiqui' }).length).toBeGreaterThan(0);
  });

  it('starts a new search on page 1 and explains an empty result', async () => {
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Showing 11–20 of 120 students');
    await user.type(searchBox(), 'nobody-by-this-name');
    expect(await screen.findByText('No students match your search.')).toBeInTheDocument();
    expect(screen.getByText('Showing 0 of 0 students')).toBeInTheDocument();
    await user.clear(searchBox());
    expect(await screen.findByText('Showing 1–10 of 120 students')).toBeInTheDocument();
  });

  it('sends the chosen department as department_id', async () => {
    const user = await openStudents();
    const gets = recordGets('/students');
    const filter = screen.getByRole('combobox', { name: 'Department' });
    await waitFor(() =>
      expect(within(filter).getByRole('option', { name: 'Computer Science' })).toBeInTheDocument(),
    );
    expect(filter).toHaveValue('');
    expect(within(filter).getAllByRole('option')[0]).toHaveTextContent('All departments');

    await user.selectOptions(filter, 'Computer Science');
    expect(await screen.findByText('No students match your search.')).toBeInTheDocument();
    expect(gets.some((url) => url.searchParams.get('department_id') === '2')).toBe(true);

    await user.selectOptions(filter, 'Software Engineering');
    expect(await screen.findByText('Showing 1–10 of 120 students')).toBeInTheDocument();
  });
});

describe('AcademicDataPage – tabs', () => {
  it('switches tabs by click and with the arrow, Home and End keys', async () => {
    const user = await openStudents();
    await user.type(searchBox(), 'Ayesha');

    await user.click(tab(/Teachers/));
    expect(tab(/Teachers/)).toHaveAttribute('aria-selected', 'true');
    expect(tab(/Students/)).toHaveAttribute('aria-selected', 'false');
    expect(await screen.findByRole('cell', { name: 'Engr. Amir Mal' })).toBeInTheDocument();
    expect(columnHeaders()).toEqual(['Teacher ID', 'Name', 'Department', 'Designation', 'Actions']);
    // A new tab starts with an empty search.
    expect(searchBox()).toHaveValue('');
    expect(screen.getByText('Showing 1–6 of 6 teachers')).toBeInTheDocument();

    await user.keyboard('{ArrowRight}');
    expect(tab(/Courses/)).toHaveAttribute('aria-selected', 'true');
    expect(tab(/Courses/)).toHaveFocus();
    expect(await screen.findByRole('cell', { name: 'Software Construction' })).toBeInTheDocument();
    expect(columnHeaders()).toEqual([
      'Course Code',
      'Course Title',
      'Department',
      'Semester',
      'Teacher',
      'Classes / Week',
      'Actions',
    ]);

    await user.keyboard('{ArrowRight}');
    expect(tab(/Enrollments/)).toHaveFocus();
    expect(await screen.findByText('Showing 1–10 of 720 enrollments')).toBeInTheDocument();
    expect(columnHeaders()).toEqual(['Student ID', 'Course', 'Actions']);
    expect(screen.getAllByRole('cell', { name: 'SE-361 Software Construction' }).length).toBe(2);
    // Enrollments have no department, so there is no department filter.
    expect(screen.queryByRole('combobox', { name: 'Department' })).not.toBeInTheDocument();

    await user.keyboard('{End}');
    expect(tab(/Availability/)).toHaveFocus();
    expect(columnHeaders()).toEqual(['Teacher', 'Day', 'Time', 'Actions']);
    expect((await screen.findAllByRole('cell', { name: 'Engr. Amir Mal' })).length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByRole('cell', { name: '08:30 – 10:00' }).length).toBeGreaterThan(0);

    await user.keyboard('{ArrowRight}');
    expect(tab(/Students/)).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(tab(/Availability/)).toHaveFocus();
    await user.keyboard('{Home}');
    expect(tab(/Students/)).toHaveAttribute('aria-selected', 'true');
    // Only the active tab is in the Tab order.
    expect(tab(/Students/)).toHaveAttribute('tabindex', '0');
    expect(tab(/Rooms/)).toHaveAttribute('tabindex', '-1');
  });

  it('keeps the active tab in the URL', async () => {
    setMockSession(ADMIN);
    const user = userEvent.setup();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`${PAGE}?tab=rooms`]}>
          <AuthProvider>
            <ToastProvider>
              <AppRoutes />
              <SearchProbe />
            </ToastProvider>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('cell', { name: 'Exam Hall A' })).toBeInTheDocument();
    expect(tab(/Rooms/)).toHaveAttribute('aria-selected', 'true');
    expect(columnHeaders()).toEqual(['Room ID', 'Room Name', 'Capacity', 'Room Type', 'Actions']);
    expect(screen.getByRole('row', { name: /H-001/ })).toHaveTextContent('Exam hall');

    await user.click(tab(/Departments/));
    expect(screen.getByTestId('search')).toHaveTextContent('?tab=departments');
    expect(await screen.findByRole('cell', { name: 'Computer Science' })).toBeInTheDocument();
  });

  it('opens the default tab for an unknown ?tab value', async () => {
    await openPage('?tab=secrets');
    expect(await screen.findByRole('cell', { name: 'Ayesha Siddiqui' })).toBeInTheDocument();
    expect(tab(/Students/)).toHaveAttribute('aria-selected', 'true');
  });
});

describe('AcademicDataPage – add and edit', () => {
  async function openAddStudent() {
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Add record' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add student' });
    await waitFor(() => expect(within(dialog).getByLabelText('Student ID')).toHaveFocus());
    return { user, dialog };
  }

  it('validates the new student, then creates it', async () => {
    const { user, dialog } = await openAddStudent();
    const field = (label: string) => within(dialog).getByLabelText(label);
    expect(field('Program')).toHaveValue('BS Software Engineering');

    await user.clear(field('Program'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter the student ID.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter the roll number.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter the name.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a department.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter the program.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a semester from 1 to 8.')).toBeInTheDocument();
    expect(field('Student ID')).toHaveAttribute('aria-invalid', 'true');

    await user.type(field('Student ID'), 'student 121');
    await user.type(field('Roll Number'), '2023-SE-121');
    await user.type(field('Name'), 'Test Student Khan');
    await user.selectOptions(field('Department'), 'Software Engineering');
    await user.type(field('Program'), 'BS Software Engineering');
    await user.selectOptions(field('Semester'), 'Semester 5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Use an ID like S-0001.')).toBeInTheDocument();
    expect(getDb().students).toHaveLength(120);

    await user.clear(field('Student ID'));
    await user.type(field('Student ID'), 's-0121');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Student added')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(getDb().students.find((s) => s.student_id === 'S-0121')).toEqual({
      student_id: 'S-0121',
      roll_number: '2023-SE-121',
      name: 'Test Student Khan',
      department_id: 1,
      program: 'BS Software Engineering',
      semester: 5,
    });
    await waitFor(() => expect(tab(/Students/)).toHaveTextContent('121'));

    await user.type(searchBox(), 'Test Student');
    const row = await screen.findByRole('row', { name: /Test Student Khan/ });
    expect(row).toHaveTextContent('S-0121');
    expect(row).toHaveTextContent('Semester 5');
  });

  it('shows the duplicate-ID message from the server and keeps the dialog open', async () => {
    const { user, dialog } = await openAddStudent();
    const field = (label: string) => within(dialog).getByLabelText(label);
    await user.type(field('Student ID'), 'S-0001');
    await user.type(field('Roll Number'), '2023-SE-999');
    await user.type(field('Name'), 'Copy Student');
    await user.selectOptions(field('Department'), 'Software Engineering');
    await user.selectOptions(field('Semester'), 'Semester 6');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await within(dialog).findByText(DUPLICATE_MESSAGES.students)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Add student' })).toBeInTheDocument();
    // Shown once, inside the dialog (no second announcement in a toast).
    expect(screen.getAllByText('The student could not be saved.')).toHaveLength(1);
    // The disabled Save button dropped focus; it moves to the message instead of <body>.
    await waitFor(() => expect(within(dialog).getByRole('alert').parentElement).toHaveFocus());
    expect(getDb().students).toHaveLength(120);

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a permission message when the server refuses the change', async () => {
    server.use(
      http.post(apiUrl('/students'), () =>
        HttpResponse.json({ detail: 'Forbidden' }, { status: 403 }),
      ),
    );
    const { user, dialog } = await openAddStudent();
    const field = (label: string) => within(dialog).getByLabelText(label);
    await user.type(field('Student ID'), 'S-0500');
    await user.type(field('Roll Number'), '2023-SE-500');
    await user.type(field('Name'), 'New Student');
    await user.selectOptions(field('Department'), 'Software Engineering');
    await user.selectOptions(field('Semester'), 'Semester 6');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('You do not have permission to change academic data.'),
    ).toBeInTheDocument();
  });

  it('edits a student with the ID read-only', async () => {
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Edit Ayesha Siddiqui' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit student' });
    const field = (label: string) => within(dialog).getByLabelText(label);

    expect(field('Student ID')).toHaveValue('S-0001');
    expect(field('Student ID')).toHaveAttribute('readonly');
    expect(within(dialog).getByText('IDs cannot be changed.')).toBeInTheDocument();
    expect(field('Roll Number')).toHaveValue('2023-SE-001');
    expect(field('Name')).toHaveValue('Ayesha Siddiqui');
    expect(field('Department')).toHaveValue('1');
    expect(field('Semester')).toHaveValue('6');
    // The first field that can be changed has focus.
    await waitFor(() => expect(field('Roll Number')).toHaveFocus());

    await user.clear(field('Name'));
    await user.type(field('Name'), 'Ayesha Khan');
    await user.selectOptions(field('Semester'), 'Semester 7');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Student updated')).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: 'Ayesha Khan' })).toBeInTheDocument();
    expect(getDb().students[0]).toMatchObject({
      student_id: 'S-0001',
      name: 'Ayesha Khan',
      semester: 7,
    });
  });

  it('opens the Add dialog of the active tab and checks the room capacity', async () => {
    const user = await openPage('?tab=rooms');
    await screen.findByRole('cell', { name: 'Exam Hall A' });
    await user.click(screen.getByRole('button', { name: 'Add record' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add room' });
    const field = (label: string) => within(dialog).getByLabelText(label);
    const save = () => user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await user.type(field('Room ID'), 'R-401');
    await user.type(field('Room Name'), 'Room 401');
    await user.type(field('Capacity'), 'abc');
    await save();
    expect(await within(dialog).findByText(CAPACITY_NUMBER_MESSAGE)).toBeInTheDocument();
    expect(field('Capacity')).toHaveAttribute('aria-invalid', 'true');

    for (const [value, message] of [
      ['-3', CAPACITY_NUMBER_MESSAGE],
      ['2.5', CAPACITY_NUMBER_MESSAGE],
      ['0', CAPACITY_RANGE_MESSAGE],
      ['5000', CAPACITY_RANGE_MESSAGE],
    ] as const) {
      await user.clear(field('Capacity'));
      await user.type(field('Capacity'), value);
      await save();
      expect(await within(dialog).findByText(message)).toBeInTheDocument();
    }
    expect(getDb().rooms).toHaveLength(6);

    await user.clear(field('Capacity'));
    await user.type(field('Capacity'), '45');
    await user.selectOptions(field('Room Type'), 'Lab');
    await save();
    expect(await screen.findByText('Room added')).toBeInTheDocument();
    expect(getDb().rooms.find((r) => r.room_id === 'R-401')).toEqual({
      room_id: 'R-401',
      room_name: 'Room 401',
      capacity: 45,
      room_type: 'LAB',
    });
    expect(await screen.findByRole('cell', { name: 'Room 401' })).toBeInTheDocument();
  });

  it('needs the availability end time after the start time', async () => {
    const user = await openPage('?tab=availability');
    await screen.findAllByRole('cell', { name: 'Engr. Amir Mal' });
    const before = getDb().availability.length;
    await user.click(screen.getByRole('button', { name: 'Add record' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add availability period' });
    const field = (label: string) => within(dialog).getByLabelText(label);
    const save = () => user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await save();
    expect(await within(dialog).findByText('Choose a teacher.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter a start time.')).toBeInTheDocument();

    await user.selectOptions(field('Teacher'), 'Dr. Sana Memon');
    await user.selectOptions(field('Day'), 'Saturday');
    await user.type(field('Start Time'), '10:00');
    await user.type(field('End Time'), '09:00');
    await save();
    expect(await within(dialog).findByText(END_TIME_AFTER_START_MESSAGE)).toBeInTheDocument();

    await user.clear(field('End Time'));
    await user.type(field('End Time'), '11:30');
    await save();
    expect(await screen.findByText('Availability period added')).toBeInTheDocument();
    expect(getDb().availability).toHaveLength(before + 1);
    expect(getDb().availability.at(-1)).toMatchObject({
      teacher_id: 'T-003',
      day: 'SATURDAY',
      start_time: '10:00',
      end_time: '11:30',
    });
  });
});

describe('AcademicDataPage – delete', () => {
  it('asks for confirmation; Cancel keeps the record, Delete removes it', async () => {
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Delete Ayesha Siddiqui' }));
    let dialog = await screen.findByRole('dialog', { name: 'Delete Ayesha Siddiqui?' });
    expect(
      within(dialog).getByText('This removes the student record. This cannot be undone.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Ayesha Siddiqui' })).toBeInTheDocument();
    expect(getDb().students).toHaveLength(120);

    await user.click(screen.getByRole('button', { name: 'Delete Ayesha Siddiqui' }));
    dialog = await screen.findByRole('dialog', { name: 'Delete Ayesha Siddiqui?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Student deleted')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('cell', { name: 'Ayesha Siddiqui' })).not.toBeInTheDocument(),
    );
    expect(getDb().students.some((s) => s.student_id === 'S-0001')).toBe(false);
    expect(await screen.findByText('Showing 1–10 of 119 students')).toBeInTheDocument();
    await waitFor(() => expect(tab(/Students/)).toHaveTextContent('119'));
  });

  it('goes back one page when the last row of a page is deleted', async () => {
    const db = getDb();
    db.students = db.students.slice(0, 11);
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Showing 11–11 of 11 students')).toBeInTheDocument();
    const last = db.students[10];
    if (!last) throw new Error('missing seed student');

    await user.click(await screen.findByRole('button', { name: `Delete ${last.name}` }));
    const dialog = await screen.findByRole('dialog', { name: `Delete ${last.name}?` });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Showing 1–10 of 10 students')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Ayesha Siddiqui' })).toBeInTheDocument();
  });

  it('shows a toast when the delete fails', async () => {
    server.use(
      http.delete(apiUrl('/students/:id'), () =>
        HttpResponse.json({ detail: 'FK violation' }, { status: 409 }),
      ),
    );
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Delete Hamza Khoso' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Hamza Khoso?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('The student could not be deleted.')).toBeInTheDocument();
    expect(
      screen.getByText('This record is still used by other data, so it cannot be deleted.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Hamza Khoso' })).toBeInTheDocument();
    expect(screen.queryByText(/FK violation/)).not.toBeInTheDocument();
  });
});

describe('AcademicDataPage – review fixes', () => {
  it('waits for the department names instead of showing ids in the cells', async () => {
    server.use(
      http.get(apiUrl('/departments'), async () => {
        await delay(150);
        const items = getDb().departments;
        return HttpResponse.json({ items, total: items.length, page: 1, page_size: 100 });
      }),
    );
    await openPage();
    const cell = await screen.findByRole('cell', { name: 'Ayesha Siddiqui' });
    const row = cell.closest('tr');
    if (!row) throw new Error('row not found');
    expect(row).toHaveTextContent('Software Engineering');
    expect(screen.queryByText('Department 1')).not.toBeInTheDocument();
  });

  it('only blocks the forms that need a list that failed to load', async () => {
    server.use(
      http.get(apiUrl('/teachers'), () => HttpResponse.json({ detail: 'down' }, { status: 500 })),
    );
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Add record' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add student' });
    await waitFor(() => expect(within(dialog).getByLabelText('Student ID')).toHaveFocus());
    expect(within(dialog).queryByText('The form could not be loaded.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await user.click(tab(/Availability/));
    await screen.findByText(/Showing 1–\d+ of \d+ availability periods/);
    await user.click(screen.getByRole('button', { name: 'Add record' }));
    const availability = await screen.findByRole('dialog', { name: 'Add availability period' });
    expect(
      await within(availability).findByText('The form could not be loaded.'),
    ).toBeInTheDocument();
    expect(within(availability).getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('words the 409 message for the record type', async () => {
    server.use(
      http.post(apiUrl('/enrollments'), () =>
        HttpResponse.json({ detail: 'unique violation' }, { status: 409 }),
      ),
    );
    const user = await openPage('?tab=enrollments');
    await screen.findByText('Showing 1–10 of 720 enrollments');
    await user.click(screen.getByRole('button', { name: 'Add record' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add enrollment' });
    const field = (label: string) => within(dialog).getByLabelText(label);
    await user.type(field('Student ID'), 'S-0001');
    await user.selectOptions(field('Course'), 'SE-361 Software Construction');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(DUPLICATE_MESSAGES.enrollments)).toBeInTheDocument();
    expect(screen.queryByText(/unique violation/)).not.toBeInTheDocument();
  });

  it('saves an edit even when the stored ID has another format', async () => {
    getDb().rooms.push({ room_id: 'LAB2', room_name: 'Old Lab', capacity: 30, room_type: 'LAB' });
    const user = await openPage('?tab=rooms');
    await user.click(await screen.findByRole('button', { name: 'Edit Old Lab' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit room' });
    const capacity = within(dialog).getByLabelText('Capacity');
    await user.clear(capacity);
    await user.type(capacity, '35');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Room updated')).toBeInTheDocument();
    expect(getDb().rooms.find((r) => r.room_id === 'LAB2')?.capacity).toBe(35);
  });

  it('explains an edit of a record that was deleted meanwhile', async () => {
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Edit Hamza Khoso' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit student' });
    const db = getDb();
    db.students = db.students.filter((s) => s.student_id !== 'S-0002');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(SAVE_NOT_FOUND_MESSAGE)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    // The table was refreshed behind the dialog.
    await waitFor(() =>
      expect(screen.queryByRole('cell', { name: 'Hamza Khoso' })).not.toBeInTheDocument(),
    );
  });

  it('moves focus to the search box when the deleted row is gone', async () => {
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Delete Ayesha Siddiqui' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Ayesha Siddiqui?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Student deleted')).toBeInTheDocument();
    await waitFor(() => expect(searchBox()).toHaveFocus());
  });

  it('shows the last page that still exists when a page empties elsewhere', async () => {
    const db = getDb();
    db.students = db.students.slice(0, 11);
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Showing 11–11 of 11 students')).toBeInTheDocument();
    const last = db.students[10];
    if (!last) throw new Error('missing seed student');
    // Someone else deleted the record first, so this delete gets 404.
    db.students = db.students.slice(0, 10);
    await user.click(await screen.findByRole('button', { name: `Delete ${last.name}` }));
    const dialog = await screen.findByRole('dialog', { name: `Delete ${last.name}?` });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('This record was already removed.')).toBeInTheDocument();
    expect(await screen.findByText('Showing 1–10 of 10 students')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Ayesha Siddiqui' })).toBeInTheDocument();
    expect(screen.queryByText('No students yet.')).not.toBeInTheDocument();
  });

  it('says when the names cannot be loaded and retries them', async () => {
    let failDepartments = true;
    server.use(
      http.get(apiUrl('/departments'), () => {
        if (failDepartments) return HttpResponse.json({ detail: 'down' }, { status: 500 });
        const items = getDb().departments;
        return HttpResponse.json({ items, total: items.length, page: 1, page_size: 100 });
      }),
    );
    const user = await openStudents();
    const alert = await screen.findByText('Some names could not be loaded.');
    const message = screen.getByText(/department filter is unavailable/);
    const filter = screen.getByRole('combobox', { name: 'Department' });
    expect(filter).toBeDisabled();
    expect(filter).toHaveAccessibleDescription(expect.stringContaining(message.textContent ?? ''));
    expect(screen.queryByText(/down/)).not.toBeInTheDocument();

    failDepartments = false;
    const box = alert.closest('[role="alert"]');
    if (!(box instanceof HTMLElement)) throw new Error('alert not found');
    await user.click(within(box).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.queryByText('Some names could not be loaded.')).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('combobox', { name: 'Department' })).toBeEnabled();
    const row = screen.getByRole('cell', { name: 'Ayesha Siddiqui' }).closest('tr');
    expect(row).toHaveTextContent('Software Engineering');
  });

  it('keeps the rows when a background refresh fails', async () => {
    setMockSession(ADMIN);
    const { queryClient } = renderApp(PAGE);
    await screen.findByRole('cell', { name: 'Ayesha Siddiqui' });
    server.use(
      http.get(apiUrl('/students'), () => HttpResponse.json({ detail: 'down' }, { status: 500 })),
    );
    await queryClient.invalidateQueries();
    await waitFor(() =>
      expect(
        queryClient.getQueryCache().findAll({ predicate: (q) => q.state.status === 'error' }),
      ).not.toHaveLength(0),
    );
    expect(screen.getByRole('cell', { name: 'Ayesha Siddiqui' })).toBeInTheDocument();
    expect(screen.getByText('Showing 1–10 of 120 students')).toBeInTheDocument();
    expect(screen.queryByText('The students could not be loaded.')).not.toBeInTheDocument();
  });

  it('labels the delete button while the record is being deleted', async () => {
    server.use(
      http.delete(apiUrl('/students/:id'), async () => {
        await delay(100);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = await openStudents();
    await user.click(screen.getByRole('button', { name: 'Delete Hamza Khoso' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Hamza Khoso?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog).findByRole('button', { name: /Deleting…/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('leaves arrow keys with modifiers to the browser', async () => {
    const user = await openStudents();
    tab(/Students/).focus();
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    expect(tab(/Students/)).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}');
    expect(tab(/Teachers/)).toHaveAttribute('aria-selected', 'true');
  });
});

describe('AcademicDataPage – academic sessions (FR-09)', () => {
  it('lists the sessions and adds a new one with dates', async () => {
    const user = await openPage('?tab=sessions');
    const table = await screen.findByRole('table');
    expect(await within(table).findByText('Fall 2026')).toBeInTheDocument();
    expect(within(table).getByText('01 Sep 2026')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add record' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add session' });
    const field = (label: string) => within(dialog).getByLabelText(label);
    await user.type(field('Session Name'), 'Fall 2027');
    fireEvent.change(field('Start Date'), { target: { value: '2027-09-01' } });
    fireEvent.change(field('End Date'), { target: { value: '2027-08-01' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('The end date must be after the start date.'),
    ).toBeInTheDocument();

    fireEvent.change(field('End Date'), { target: { value: '2028-01-15' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Session added')).toBeInTheDocument();
    expect(getDb().sessions.map((s) => s.name)).toContain('Fall 2027');
  });
});
