import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { FormField } from './FormField';
import { Input } from './Input';
import { PasswordInput } from './PasswordInput';
import { TextArea } from './TextArea';

describe('FormField', () => {
  it('links the label to the control', () => {
    render(<FormField label="Email">{(field) => <Input {...field} />}</FormField>);
    expect(screen.getByLabelText('Email')).toBeInstanceOf(HTMLInputElement);
  });

  it('shows the error, marks the control invalid and describes it', () => {
    render(
      <FormField label="Email" error="Enter a valid email" hint="Use your university email">
        {(field) => <Input {...field} />}
      </FormField>,
    );
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email');
    expect(input).toHaveAccessibleDescription('Enter a valid email Use your university email');
    expect(input.parentElement).toHaveClass('input--invalid');
  });

  it('has no description or invalid state without error or hint', () => {
    render(<FormField label="Name">{(field) => <Input {...field} />}</FormField>);
    const input = screen.getByLabelText('Name');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders "(optional)" and custom label notes after the label', () => {
    const { rerender } = render(
      <FormField label="Phone" optional>
        {(field) => <Input {...field} />}
      </FormField>,
    );
    expect(screen.getByText('(optional)')).toHaveClass('field__note');

    rerender(
      <FormField label="Rejection reason" labelNote="(required to reject)">
        {(field) => <TextArea {...field} />}
      </FormField>,
    );
    expect(screen.getByLabelText('Rejection reason (required to reject)')).toBeInstanceOf(
      HTMLTextAreaElement,
    );
  });

  it('sets aria-required and supports a visually hidden label', () => {
    render(
      <FormField label="Search students" labelHidden required>
        {(field) => <Input {...field} leadingIcon="search" placeholder="Search by name or ID" />}
      </FormField>,
    );
    const input = screen.getByRole('textbox', { name: 'Search students' });
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(screen.getByText('Search students')).toHaveClass('sr-only');
  });

  it('works with react-hook-form register()', async () => {
    const onSubmit = vi.fn();
    function Form() {
      const { register, handleSubmit } = useForm<{ email: string; reason: string }>();
      return (
        <form onSubmit={handleSubmit((values) => onSubmit(values))}>
          <FormField label="Email">
            {(field) => <Input {...field} {...register('email')} />}
          </FormField>
          <FormField label="Reason">
            {(field) => <TextArea {...field} {...register('reason')} />}
          </FormField>
          <button type="submit">Send</button>
        </form>
      );
    }
    const user = userEvent.setup();
    render(<Form />);
    await user.type(screen.getByLabelText('Email'), 'hod.cs@usindh.edu.pk');
    await user.type(screen.getByLabelText('Reason'), 'Overlap');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).toHaveBeenCalledWith({ email: 'hod.cs@usindh.edu.pk', reason: 'Overlap' });
  });
});

describe('Input', () => {
  it('renders a trailing element and can be marked invalid directly', () => {
    render(<Input aria-label="Code" invalid trailing={<span>kg</span>} />);
    expect(screen.getByRole('textbox', { name: 'Code' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('kg')).toBeInTheDocument();
  });

  it('focuses the native input when the box padding or icon is pressed', async () => {
    const user = userEvent.setup();
    render(<Input aria-label="Search" leadingIcon="search" />);
    const input = screen.getByRole('textbox', { name: 'Search' });
    const box = input.parentElement;
    if (!box) throw new Error('box not found');
    await user.click(box);
    expect(input).toHaveFocus();
    input.blur();
    const icon = box.querySelector('svg');
    if (!icon) throw new Error('icon not found');
    await user.click(icon);
    expect(input).toHaveFocus();
  });

  it('applies the disabled style', () => {
    render(<Input aria-label="Code" disabled />);
    const input = screen.getByRole('textbox', { name: 'Code' });
    expect(input).toBeDisabled();
    expect(input.parentElement).toHaveClass('input--disabled');
  });
});

describe('PasswordInput', () => {
  it('toggles visibility with an accessible button', async () => {
    const user = userEvent.setup();
    render(<FormField label="Password">{(field) => <PasswordInput {...field} />}</FormField>);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');

    const toggle = screen.getByRole('button', { name: 'Show password' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(toggle).toHaveAttribute('type', 'button');

    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.keyboard('{Enter}');
    expect(input).toHaveAttribute('type', 'password');
  });

  it('points aria-controls at the input even without FormField', () => {
    render(<PasswordInput aria-label="New password" autoComplete="new-password" />);
    const input = screen.getByLabelText('New password');
    expect(input.id).not.toBe('');
    expect(input).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute(
      'aria-controls',
      input.id,
    );
  });

  it('disables the toggle when the field is disabled', () => {
    render(<PasswordInput aria-label="Password" disabled />);
    expect(screen.getByRole('button', { name: 'Show password' })).toBeDisabled();
  });
});
