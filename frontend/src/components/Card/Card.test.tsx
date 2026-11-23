import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Pill } from '../Pill/Pill';
import { Card } from './Card';

describe('Card', () => {
  it('renders a section labelled by its title', () => {
    render(
      <Card title="Needs your attention" subtitle="Two items">
        <p>Body</p>
      </Card>,
    );
    const region = screen.getByRole('region', { name: 'Needs your attention' });
    expect(region.tagName).toBe('SECTION');
    expect(region).toHaveClass('card');
    expect(screen.getByRole('heading', { level: 2, name: 'Needs your attention' })).toBeVisible();
    expect(screen.getByText('Two items')).toHaveClass('card__sub');
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('renders header actions and an inline badge', () => {
    render(
      <Card
        title="Class timetable · Semester 6"
        subtitle="Version 3 · Published to teachers and students"
        badge={<Pill tone="amber">Draft v4</Pill>}
        actions={<Pill tone="green">Published</Pill>}
      >
        grid
      </Card>,
    );
    expect(screen.getByText('Draft v4').closest('.card__title-row')).not.toBeNull();
    expect(screen.getByText('Published').closest('.card__actions')).not.toBeNull();
    // A header with a right-side item gets the 16px gap of the dashboard card.
    expect(screen.getByText('Published').closest('.card__header')).toHaveClass(
      'card__header--gap-md',
    );
  });

  it('applies padding and tone variants and a custom element', () => {
    const { container } = render(
      <Card as="div" padding="sm" tone="subtle" title="Good to know" smallTitle>
        x
      </Card>,
    );
    const card = container.firstElementChild;
    expect(card?.tagName).toBe('DIV');
    expect(card).toHaveClass('card', 'card--pad-sm', 'card--subtle');
    // A plain div is not given an accessible name.
    expect(card).not.toHaveAttribute('aria-labelledby');
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Good to know' })).toHaveClass('card__title--sm');
  });

  it('supports article, heading level 3 and passes extra attributes', () => {
    render(
      <Card as="article" title="Decision" headingLevel={3} data-testid="c" id="decision">
        x
      </Card>,
    );
    const article = screen.getByRole('article', { name: 'Decision' });
    expect(article).toHaveAttribute('id', 'decision');
    expect(screen.getByRole('heading', { level: 3, name: 'Decision' })).toBeInTheDocument();
  });

  it('renders without a header when no title is given', () => {
    const { container } = render(<Card>Only content</Card>);
    expect(container.querySelector('.card__header')).toBeNull();
    expect(container.firstElementChild).not.toHaveAttribute('aria-labelledby');
    expect(screen.getByText('Only content')).toBeInTheDocument();
  });

  it('has no header gap for a plain titled card, like .card h2', () => {
    render(
      <Card title="Needs your attention">
        <p>list</p>
      </Card>,
    );
    const header = screen.getByRole('heading').closest('.card__header');
    expect(header?.className).not.toMatch(/card__header--gap/);
  });

  it('lets the caller choose the header gap', () => {
    const { rerender } = render(
      <Card
        title="Recent activity"
        actions={<a href="/history">View full change history</a>}
        headerGap="sm"
      >
        list
      </Card>,
    );
    const header = () => screen.getByRole('heading').closest('.card__header');
    expect(header()).toHaveClass('card__header--gap-sm');
    rerender(
      <Card title="Recent activity" actions={<a href="/history">View</a>} headerGap="none">
        list
      </Card>,
    );
    expect(header()?.className).not.toMatch(/card__header--gap/);
    rerender(
      <Card title="This week" headerGap="md">
        grid
      </Card>,
    );
    expect(header()).toHaveClass('card__header--gap-md');
  });

  it('does not render empty wrappers for false or empty slots', () => {
    const { container } = render(
      <Card title="Settings" subtitle={false} actions="" badge={null}>
        {false}
      </Card>,
    );
    expect(container.querySelector('.card__sub')).toBeNull();
    expect(container.querySelector('.card__actions')).toBeNull();
    expect(container.querySelector('.card__header')?.className).not.toMatch(/gap/);
  });

  it('does not render a header when only false values are given', () => {
    const { container } = render(<Card title={false}>Body</Card>);
    expect(container.querySelector('.card__header')).toBeNull();
    expect(container.firstElementChild).not.toHaveAttribute('aria-labelledby');
  });

  it('renders text as plain text', () => {
    render(<Card title="<b>x</b>">y</Card>);
    expect(screen.getByRole('heading', { name: '<b>x</b>' })).toBeInTheDocument();
  });
});
