import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { StepIndicator } from '../StepIndicator/StepIndicator';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';
import { SegmentedControl } from './SegmentedControl';

function TypeToggle() {
  const [value, setValue] = useState<'CLASS' | 'EXAMINATION'>('CLASS');
  return (
    <SegmentedControl
      label="Timetable type"
      value={value}
      onChange={setValue}
      options={[
        { value: 'CLASS', label: 'Regular class' },
        { value: 'EXAMINATION', label: 'Examination' },
      ]}
    />
  );
}

describe('SegmentedControl', () => {
  it('is a labelled radio group that works with clicks and arrow keys', async () => {
    const user = userEvent.setup();
    render(<TypeToggle />);
    const group = screen.getByRole('radiogroup', { name: 'Timetable type' });
    expect(group).toBeInTheDocument();
    const regular = screen.getByRole('radio', { name: 'Regular class' });
    const exam = screen.getByRole('radio', { name: 'Examination' });
    expect(regular).toBeChecked();
    await user.click(exam);
    expect(exam).toBeChecked();
    expect(exam.closest('label')).toHaveClass('seg__option--on');
    await user.keyboard('{ArrowLeft}');
    expect(regular).toBeChecked();
  });
});

describe('StepIndicator', () => {
  it('marks the current step for assistive technology', () => {
    render(
      <StepIndicator
        label="Approval progress"
        steps={[
          { title: 'Generated', description: 'Draft v4 · 0 hard conflicts', state: 'done' },
          { title: 'Decision', description: 'Waiting for Department Head', state: 'current' },
          { title: 'Published', description: 'After approval only', state: 'upcoming' },
        ]}
      />,
    );
    const list = screen.getByRole('list', { name: 'Approval progress' });
    const items = list.querySelectorAll('li');
    expect(items).toHaveLength(3);
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).toHaveTextContent('Generated, completed');
    expect(items[2]).toHaveClass('step--upcoming');
  });
});

describe('ConfirmDialog', () => {
  it('focuses Cancel first and confirms only on the confirm button', async () => {
    const user = userEvent.setup();
    let confirmed = 0;
    let cancelled = 0;
    render(
      <ConfirmDialog
        open
        title="Approve this timetable?"
        description="It can then be published."
        confirmLabel="Approve"
        confirmVariant="success"
        onConfirm={() => (confirmed += 1)}
        onCancel={() => (cancelled += 1)}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Approve this timetable?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(confirmed).toBe(1);
    await user.keyboard('{Escape}');
    expect(cancelled).toBe(1);
  });

  it('cannot be closed while the action runs', async () => {
    const user = userEvent.setup();
    let cancelled = 0;
    render(
      <ConfirmDialog
        open
        loading
        title="Publish?"
        confirmLabel="Publish"
        loadingLabel="Publishing…"
        onConfirm={() => undefined}
        onCancel={() => (cancelled += 1)}
      />,
    );
    expect(screen.getByRole('button', { name: /Publishing…/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.keyboard('{Escape}');
    expect(cancelled).toBe(0);
  });
});
