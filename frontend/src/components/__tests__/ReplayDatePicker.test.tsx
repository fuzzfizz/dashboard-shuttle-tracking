import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReplayDatePicker, formatTriggerDate } from '../ReplayDatePicker';

describe('ReplayDatePicker', () => {
  it('formats YYYY-MM-DD dates concisely for the trigger label', () => {
    expect(formatTriggerDate('2026-11-18')).toBe('18 Nov 2026');
    expect(formatTriggerDate('2026-12-02')).toBe('2 Dec 2026');
  });

  it('opens custom calendar popover, disables out-of-retention days, and selects clicked date', () => {
    const onDateChange = vi.fn();

    render(
      <ReplayDatePicker
        selectedDate="2026-11-25"
        minDate="2026-11-19"
        maxDate="2026-12-02"
        onDateChange={onDateChange}
      />
    );

    const trigger = screen.getByTestId('date-picker-trigger');
    expect(trigger).toHaveTextContent('25 Nov 2026');
    expect(screen.queryByTestId('calendar-popover')).toBeNull();

    fireEvent.click(trigger);

    const popover = screen.getByTestId('calendar-popover');
    expect(popover).toBeInTheDocument();
    expect(screen.getByText('November 2026')).toBeInTheDocument();

    // Out-of-retention date (Nov 18 < Nov 19) is disabled
    const nov18 = popover.querySelector('[data-date="2026-11-18"]') as HTMLButtonElement;
    expect(nov18).toBeDisabled();

    // Selected date (Nov 25) is marked with aria-pressed="true"
    const nov25 = popover.querySelector('[data-date="2026-11-25"]') as HTMLButtonElement;
    expect(nov25).toHaveAttribute('aria-pressed', 'true');

    // Valid date (Nov 20) triggers onDateChange and closes popover
    const nov20 = popover.querySelector('[data-date="2026-11-20"]') as HTMLButtonElement;
    expect(nov20).not.toBeDisabled();
    fireEvent.click(nov20);

    expect(onDateChange).toHaveBeenCalledWith('2026-11-20');
    expect(screen.queryByTestId('calendar-popover')).toBeNull();
  });

  it('navigates between allowed months and clamps at min/max month bounds', () => {
    render(
      <ReplayDatePicker
        selectedDate="2026-11-25"
        minDate="2026-11-19"
        maxDate="2026-12-02"
        onDateChange={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('date-picker-trigger'));

    const prevMonthBtn = screen.getByRole('button', { name: 'Previous month' });
    const nextMonthBtn = screen.getByRole('button', { name: 'Next month' });

    // November is the minimum allowed month
    expect(prevMonthBtn).toBeDisabled();
    expect(nextMonthBtn).not.toBeDisabled();

    // Switch to December 2026
    fireEvent.click(nextMonthBtn);
    expect(screen.getByText('December 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous month' })).not.toBeDisabled();
  });

  it('jumps to Today (maxDate) and closes on Escape key', () => {
    const onDateChange = vi.fn();

    render(
      <ReplayDatePicker
        selectedDate="2026-11-25"
        minDate="2026-11-19"
        maxDate="2026-12-02"
        onDateChange={onDateChange}
      />
    );

    fireEvent.click(screen.getByTestId('date-picker-trigger'));
    expect(screen.getByTestId('calendar-popover')).toBeInTheDocument();

    // Press Escape to dismiss
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('calendar-popover')).toBeNull();

    // Re-open and click Today button
    fireEvent.click(screen.getByTestId('date-picker-trigger'));
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onDateChange).toHaveBeenCalledWith('2026-12-02');
    expect(screen.queryByTestId('calendar-popover')).toBeNull();
  });
});
