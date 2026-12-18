import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { VehicleComparisonChart } from '../VehicleComparisonChart';
import { Trend7DayChart } from '../Trend7DayChart';
import { HourlyActivityChart } from '../HourlyActivityChart';

describe('Fleet Sub-Charts', () => {
  it('renders VehicleComparisonChart with bars and fleet average line', () => {
    const items = [
      { vehicleId: 'BUS-01', distanceKm: 40, percentageOfMax: 100, activeMinutes: 120 },
      { vehicleId: 'BUS-02', distanceKm: 20, percentageOfMax: 50, activeMinutes: 60 },
    ];
    render(<VehicleComparisonChart items={items} avgDistanceKm={30} />);
    expect(screen.getByText('BUS-01')).toBeInTheDocument();
    expect(screen.getByText('40.0 km')).toBeInTheDocument();
    expect(screen.getByText('BUS-02')).toBeInTheDocument();
    expect(screen.getByText('20.0 km')).toBeInTheDocument();
    expect(screen.getByText(/Fleet Avg/i)).toBeInTheDocument();
  });

  it('renders Trend7DayChart with SVG path and day labels', () => {
    const points = [
      { date: '2026-10-30', dayLabel: 'Fri 30', totalDistanceKm: 50, isToday: false },
      { date: '2026-11-05', dayLabel: 'Today', totalDistanceKm: 80, isToday: true },
    ];
    const { container } = render(<Trend7DayChart points={points} />);
    expect(screen.getByText('Fri 30')).toBeInTheDocument();
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.querySelector('path')).toBeInTheDocument();
  });

  it('shows a chart gap for a missing date and keeps a measured zero on the baseline', () => {
    const points = [
      { date: '2026-11-03', dayLabel: 'Tue 3', totalDistanceKm: 12, isToday: false },
      { date: '2026-11-04', dayLabel: 'Wed 4', totalDistanceKm: null, isToday: false },
      { date: '2026-11-05', dayLabel: 'Today', totalDistanceKm: 0, isToday: true },
    ];
    const { container } = render(<Trend7DayChart points={points} />);
    const gap = screen.getByLabelText('Wed 4: ไม่มีข้อมูล');
    expect(gap.tagName).toBe('text');
    expect(screen.getByLabelText('Today: 0.0 km').tagName).toBe('circle');
    expect(container.querySelector('path[stroke="#10b981"]')?.getAttribute('d')).toMatch(/^M [^L]+ M [^L]+$/);
    fireEvent.focus(gap.parentElement!);
    expect(screen.getByRole('tooltip')).toHaveTextContent('ไม่มีข้อมูล');
  });

  it('displays interactive guideline and tooltip badge when hovered on Trend7DayChart', () => {
    const points = [
      { date: '2026-11-04', dayLabel: 'พฤ. 4', totalDistanceKm: 45.2, isToday: false },
      { date: '2026-11-05', dayLabel: 'วันนี้', totalDistanceKm: 78.6, isToday: true },
    ];
    const { container } = render(<Trend7DayChart points={points} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();

    fireEvent.pointerMove(svg!, { clientX: 250, clientY: 50 });

    const guideline = container.querySelector('[data-testid="trend-guideline"]');
    expect(guideline).toBeInTheDocument();
    expect(guideline).toHaveAttribute('aria-hidden', 'true');

    const tooltip = container.querySelector('[data-testid="trend-tooltip"]');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveAttribute('role', 'tooltip');
    expect(tooltip).toHaveTextContent(/km/);

    fireEvent.pointerLeave(svg!);
    expect(container.querySelector('[data-testid="trend-tooltip"]')).not.toBeInTheDocument();
  });

  it('renders HourlyActivityChart with SVG trend line, area, and hourly points', () => {
    const hours = [
      { hour: 7, hourLabel: '07:00', intensity: 0.9, distanceKm: 12.5, isPeak: true },
      { hour: 12, hourLabel: '12:00', intensity: 0.4, distanceKm: 4.2, isPeak: false },
      { hour: 17, hourLabel: '17:00', intensity: 0.8, distanceKm: 11.0, isPeak: true },
    ];
    const { container } = render(<HourlyActivityChart hours={hours} />);
    expect(screen.getByText('07:00')).toBeInTheDocument();
    expect(screen.getByText('12:00')).toBeInTheDocument();
    expect(screen.getByText('17:00')).toBeInTheDocument();
    expect(screen.getByText(/Fleet Hourly Activity/i)).toBeInTheDocument();

    // Verify SVG and path elements
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const paths = container.querySelectorAll('path');
    expect(paths.length).toBeGreaterThanOrEqual(2); // Area path and line stroke path
  });

  it('displays interactive guideline and tooltip badge when hovered on HourlyActivityChart', () => {
    const hours = [
      { hour: 7, hourLabel: '07:00', intensity: 0.9, distanceKm: 12.5, isPeak: true },
      { hour: 8, hourLabel: '08:00', intensity: 1.0, distanceKm: 15.0, isPeak: true },
      { hour: 12, hourLabel: '12:00', intensity: 0.4, distanceKm: 4.2, isPeak: false },
    ];
    const { container } = render(<HourlyActivityChart hours={hours} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();

    // Trigger pointer move on SVG
    fireEvent.pointerMove(svg!, { clientX: 200, clientY: 50 });

    // Guideline line should appear
    expect(container.querySelector('[data-testid="hourly-guideline"]')).toBeInTheDocument();

    // Floating tooltip badge should show formatted distance
    const tooltip = container.querySelector('[data-testid="hourly-tooltip"]');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent(/km/);

    // Pointer leave should dismiss the tooltip
    fireEvent.pointerLeave(svg!);
    expect(container.querySelector('[data-testid="hourly-tooltip"]')).not.toBeInTheDocument();
  });

  it('renders charts with vehicle-specific labels and selection highlights', () => {
    const items = [
      { vehicleId: 'BUS-01', distanceKm: 40, percentageOfMax: 100, activeMinutes: 120 },
      { vehicleId: 'BUS-02', distanceKm: 20, percentageOfMax: 50, activeMinutes: 60 },
    ];
    const { container: compContainer } = render(
      <VehicleComparisonChart items={items} avgDistanceKm={30} selectedVehicleId="BUS-01" />
    );
    expect(compContainer.querySelector('[data-selected="true"]')).toHaveTextContent('BUS-01');

    render(
      <Trend7DayChart
        points={[{ date: '2026-11-05', dayLabel: 'Today', totalDistanceKm: 25, isToday: true }]}
        selectedVehicleId="BUS-01"
      />
    );
    expect(screen.getByText('Total Distance for BUS-01 (km/day)')).toBeInTheDocument();

    render(
      <HourlyActivityChart
        hours={[{ hour: 8, hourLabel: '08:00', intensity: 0.8, distanceKm: 5, isPeak: true }]}
        selectedVehicleId="BUS-01"
      />
    );
    expect(screen.getByText('Hourly Activity for BUS-01')).toBeInTheDocument();
  });

  it('renders Trend7DayChart with 30 points for monthly trend without overlapping labels', () => {
    const points30 = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      dayLabel: `${i + 1} Nov`,
      totalDistanceKm: 20 + (i % 5) * 5,
      isToday: i === 29,
    }));

    const { container } = render(<Trend7DayChart points={points30} timeframe="month" />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.querySelector('path')).toBeInTheDocument();
    expect(
      screen.getByText('Total Fleet Distance (km/day, last 30 days)')
    ).toBeInTheDocument();
    // Verify decimation: not every single day label is rendered as full text to avoid clutter
    const renderedTexts = screen.getAllByText(/Nov|Today/);
    expect(renderedTexts.length).toBeLessThanOrEqual(10);
    expect(renderedTexts.length).toBeGreaterThanOrEqual(4);
  });

  it('renders Trend7DayChart with 12 points for yearly trend showing monthly labels', () => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const points12 = months.map((m, i) => ({
      date: `2026-${String(i + 1).padStart(2, '0')}-01`,
      dayLabel: m,
      totalDistanceKm: 200 + i * 20,
      isToday: i === 10,
    }));

    render(
      <Trend7DayChart
        points={points12}
        timeframe="year"
        selectedVehicleId="BUS-01"
        vehicleLabel="BUS-01 (Express)"
      />
    );
    expect(screen.getByText('Jan')).toBeInTheDocument();
    expect(screen.getByText('Dec')).toBeInTheDocument();
    expect(
      screen.getByText('Total Distance for BUS-01 (Express) (km/month, last 12 months)')
    ).toBeInTheDocument();
  });

  it('renders Trend7DayChart with week timeframe header', () => {
    const points = [
      { date: '2026-11-05', dayLabel: 'Today', totalDistanceKm: 25, isToday: true },
    ];
    render(<Trend7DayChart points={points} timeframe="week" selectedVehicleId="BUS-01" />);
    expect(
      screen.getByText('Total Distance for BUS-01 (km/day, last 7 days)')
    ).toBeInTheDocument();
  });

  it('displays "This Month" instead of "Today" in tooltip badge when hovered on the current month in yearly trend chart', () => {
    const points12 = [
      { date: '2026-10-01', dayLabel: 'Oct', totalDistanceKm: 250, isToday: false },
      { date: '2026-11-01', dayLabel: 'Nov', totalDistanceKm: 420.5, isToday: true },
    ];

    const { container } = render(<Trend7DayChart points={points12} timeframe="year" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();

    svg!.getBoundingClientRect = () =>
      ({ width: 500, height: 180, left: 0, top: 0, right: 500, bottom: 180 } as any);

    // Hover over the second point (current month at x = 460)
    fireEvent.pointerMove(svg!, { clientX: 460, clientY: 50 });

    const tooltip = container.querySelector('[data-testid="trend-tooltip"]');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('This Month');
    expect(tooltip).not.toHaveTextContent('Today');
    expect(tooltip).toHaveTextContent('Month: Nov');
    expect(tooltip).toHaveTextContent('420.5 km');
  });

  it('displays Max: 0.0 km in HourlyActivityChart when all hours have 0 distance', () => {
    const emptyHours = [
      { hour: 7, hourLabel: '07:00', intensity: 0, distanceKm: 0, isPeak: true },
      { hour: 8, hourLabel: '08:00', intensity: 0, distanceKm: 0, isPeak: true },
    ];
    render(<HourlyActivityChart hours={emptyHours} />);
    expect(screen.getByText('Max: 0.0 km')).toBeInTheDocument();
  });
});
