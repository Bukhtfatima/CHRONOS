import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { FormField } from '../FormField/FormField';
import { Select, type SelectOption } from './Select';

const DAYS: SelectOption[] = [
  { value: 'MONDAY', label: 'Monday' },
  { value: 'TUESDAY', label: 'Tuesday' },
  { value: 'SATURDAY', label: 'Saturday', disabled: true },
];

describe('Select', () => {
  it('renders options and a disabled placeholder that is selected by default', () => {
    render(<Select aria-label="Day" options={DAYS} placeholder="Select a day" />);
    const select = screen.getByRole('combobox', { name: 'Day' });
    expect(select).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Select a day' })).toBeDisabled();
    expect(screen.getByRole('option', { name: 'Saturday' })).toBeDisabled();
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  it('selects the first option when there is no placeholder', () => {
    render(<Select aria-label="Day" options={DAYS} />);
    expect(screen.getByRole('combobox', { name: 'Day' })).toHaveValue('MONDAY');
  });

  it('receives FormField props and shows the error state', () => {
    render(
      <FormField label="Room" error="Choose a room">
        {(field) => (
          <Select {...field} options={[{ value: '204', label: 'Room 204 (60 seats)' }]} />
        )}
      </FormField>,
    );
    const select = screen.getByRole('combobox', { name: 'Room' });
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Choose a room');
    expect(select.parentElement).toHaveClass('select--invalid');
  });

  it('calls onChange in controlled mode', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Select aria-label="Day" options={DAYS} value="MONDAY" onChange={onChange} />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Day' }), 'TUESDAY');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('works with react-hook-form register()', async () => {
    const onSubmit = vi.fn();
    function Form() {
      const { register, handleSubmit } = useForm<{ day: string }>({ defaultValues: { day: '' } });
      return (
        <form onSubmit={handleSubmit((values) => onSubmit(values))}>
          <FormField label="Day">
            {(field) => (
              <Select {...field} {...register('day')} options={DAYS} placeholder="Select a day" />
            )}
          </FormField>
          <button type="submit">Save</button>
        </form>
      );
    }
    const user = userEvent.setup();
    render(<Form />);
    const select = screen.getByLabelText('Day');
    expect(select).toHaveValue('');
    await user.selectOptions(select, 'TUESDAY');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith({ day: 'TUESDAY' });
  });

  it('renders a list box without a chevron when multiple', () => {
    const { container } = render(<Select aria-label="Days" options={DAYS} multiple />);
    expect(screen.getByRole('listbox', { name: 'Days' })).toBeInTheDocument();
    expect(container.querySelector('.select__chev')).toBeNull();
    expect(container.firstElementChild).toHaveClass('select--multiple');
  });
});
