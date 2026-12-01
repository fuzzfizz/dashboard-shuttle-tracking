import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { FleetDistanceAnalyticsCard } from '../FleetDistanceAnalyticsCard';
import { DailyMetricsMap } from '../../types/metrics';
import { FleetMap } from '../../types/telemetry';
import * as historicalService from '../../services/historicalTelemetryService';

describe('FleetDistanceAnalyticsCard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const mockDailyMetrics: DailyMetricsMap = {
    'BUS-01': {
      vehicle_id: 'BUS-01',
      date: '2026-11-05',
      total_distance_km: 45.0,
      max_speed_kmh: 40,
      avg_speed_kmh: 20,
      active_minutes: 120,
      last_updated_at: '2026-11-05T10:00:00Z',
    },
    'BUS-02': {
      vehicle_id: 'BUS-02',
      date: '2026-11-05',
      total_distance_km: 35.0,
      max_speed_kmh: 35,
      avg_speed_kmh: 18,
      active_minutes: 90,
      last_updated_at: '2026-11-05T10:00:00Z',
    },
  };

  const mockVehicles: FleetMap = {
    'BUS-01': { vehicle_id: 'BUS-01', lat: 18.79, lng: 98.98, speed: 20, timestamp: Date.now() },
    'BUS-02': { vehicle_id: 'BUS-02', lat: 18.80, lng: 98.99, speed: 15, timestamp: Date.now() },
  };

  it('renders analytics chart card without executive KPI stat cards, focusing on charts', () => {
    render(
      <FleetDistanceAnalyticsCard
        dailyMetrics={mockDailyMetrics}
        vehicles={mockVehicles}
        lastSeenMap={{}}
      />
    );

    // Header title
    expect(screen.getByText('สถิติระยะทางวิ่ง')).toBeInTheDocument();
    // Executive KPI stat cards are removed as requested
    expect(screen.queryByText('ระยะทางรวมวันนี้')).toBeNull();
    expect(screen.queryByText('เฉลี่ยต่อคัน')).toBeNull();
    expect(screen.queryByText('คันที่วิ่งมากสุด')).toBeNull();
    expect(screen.queryByText('เวลาวิ่งสะสมรวม')).toBeNull();
    // Default chart: By vehicle comparison
    expect(screen.getAllByText(/BUS-01/i).length).toBeGreaterThanOrEqual(1);
  });

  it('renders both VehicleComparisonChart and Trend7DayChart side-by-side without HourlyActivityChart', () => {
    render(
      <FleetDistanceAnalyticsCard
        dailyMetrics={mockDailyMetrics}
        vehicles={mockVehicles}
        lastSeenMap={{}}
      />
    );

    // Both panels visible simultaneously by default (Today comparison + 7-day trend)
    expect(screen.getByText('เปรียบเทียบรายคัน')).toBeInTheDocument();
    expect(screen.getByText('แนวโน้มระยะทาง')).toBeInTheDocument();
    expect(screen.getByText('7 วันย้อนหลัง')).toBeInTheDocument();
    expect(screen.getAllByText('BUS-01').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/ปริมาณระยะทางสะสมของกองรถ/i)).toBeInTheDocument();

    // Hourly activity chart is removed
    expect(screen.queryByText(/กิจกรรมรายชั่วโมง/i)).toBeNull();
    expect(screen.queryByText(/แสดงความหนาแน่นการวิ่ง/i)).toBeNull();
  });

  it('toggles collapse and expand when header toggle is clicked', () => {
    render(
      <FleetDistanceAnalyticsCard
        dailyMetrics={mockDailyMetrics}
        vehicles={mockVehicles}
        lastSeenMap={{}}
      />
    );

    const toggleBtn = screen.getByRole('button', { name: /ย่อการ์ด|ขยายการ์ด/i });
    fireEvent.click(toggleBtn);
    expect(screen.queryByText('เปรียบเทียบรายคัน')).toBeNull();
    expect(screen.queryByText('แนวโน้มระยะทาง')).toBeNull();

    fireEvent.click(toggleBtn);
    expect(screen.getByText('เปรียบเทียบรายคัน')).toBeInTheDocument();
    expect(screen.getByText('แนวโน้มระยะทาง')).toBeInTheDocument();
  });

  it('renders Vehicle Selector with all options and allows vehicle selection', () => {
    const mockPastRecords = [
      { vehicle_id: 'BUS-03', date: '2026-11-04', total_distance_km: 25.0, active_minutes: 60 },
    ];

    render(
      <FleetDistanceAnalyticsCard
        dailyMetrics={mockDailyMetrics}
        vehicles={mockVehicles}
        lastSeenMap={{}}
        past7DayRecords={mockPastRecords}
      />
    );

    // Vehicle selector exists with accessible label
    const selector = screen.getByRole('combobox', { name: /เลือกคันรถสำหรับดูกราฟ/i });
    expect(selector).toBeInTheDocument();

    // Options exist: 'all', 'BUS-01', 'BUS-02', 'BUS-03'
    expect(screen.getByRole('option', { name: /^ทุกคัน$/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /BUS-01/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /BUS-02/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /BUS-03/i })).toBeInTheDocument();
  });

  it('filters historical trend chart immediately to selected vehicle', () => {
    const mockPastRecords = [
      { vehicle_id: 'BUS-01', date: '2026-11-04', total_distance_km: 20.0, active_minutes: 60 },
      { vehicle_id: 'BUS-02', date: '2026-11-04', total_distance_km: 15.0, active_minutes: 45 },
    ];

    render(
      <FleetDistanceAnalyticsCard
        dailyMetrics={mockDailyMetrics}
        vehicles={mockVehicles}
        lastSeenMap={{}}
        past7DayRecords={mockPastRecords}
      />
    );

    const selector = screen.getByRole('combobox', { name: /เลือกคันรถสำหรับดูกราฟ/i });
    fireEvent.change(selector, { target: { value: 'BUS-01' } });

    expect(screen.getByText(/ปริมาณระยะทางสะสมของ BUS-01/i)).toBeInTheDocument();
  });

  it('highlights the selected vehicle row in VehicleComparisonChart', () => {
    const { container } = render(
      <FleetDistanceAnalyticsCard
        dailyMetrics={mockDailyMetrics}
        vehicles={mockVehicles}
        lastSeenMap={{}}
      />
    );

    const selector = screen.getByRole('combobox', { name: /เลือกคันรถสำหรับดูกราฟ/i });
    fireEvent.change(selector, { target: { value: 'BUS-01' } });

    // Selected vehicle row should have data-selected="true"
    const selectedRow = container.querySelector('[data-selected="true"]');
    expect(selectedRow).not.toBeNull();
    expect(selectedRow).toHaveTextContent('BUS-01');
  });

  describe('Timeframe Selector & Dynamic Tabs (Task 4)', () => {
    it('renders 4 timeframe buttons (วันนี้, สัปดาห์, เดือน, ปี) with วันนี้ pressed by default', () => {
      render(
        <FleetDistanceAnalyticsCard
          dailyMetrics={mockDailyMetrics}
          vehicles={mockVehicles}
          lastSeenMap={{}}
        />
      );

      const todayBtn = screen.getByRole('button', { name: 'วันนี้' });
      const weekBtn = screen.getByRole('button', { name: 'สัปดาห์' });
      const monthBtn = screen.getByRole('button', { name: 'เดือน' });
      const yearBtn = screen.getByRole('button', { name: 'ปี' });

      expect(todayBtn).toBeInTheDocument();
      expect(weekBtn).toBeInTheDocument();
      expect(monthBtn).toBeInTheDocument();
      expect(yearBtn).toBeInTheDocument();

      expect(todayBtn).toHaveAttribute('aria-pressed', 'true');
      expect(weekBtn).toHaveAttribute('aria-pressed', 'false');
      expect(monthBtn).toHaveAttribute('aria-pressed', 'false');
      expect(yearBtn).toHaveAttribute('aria-pressed', 'false');
    });

    it('switches active timeframe and toggles aria-pressed when timeframe buttons are clicked', () => {
      render(
        <FleetDistanceAnalyticsCard
          dailyMetrics={mockDailyMetrics}
          vehicles={mockVehicles}
          lastSeenMap={{}}
        />
      );

      const todayBtn = screen.getByRole('button', { name: 'วันนี้' });
      const weekBtn = screen.getByRole('button', { name: 'สัปดาห์' });
      const monthBtn = screen.getByRole('button', { name: 'เดือน' });
      const yearBtn = screen.getByRole('button', { name: 'ปี' });

      fireEvent.click(weekBtn);
      expect(todayBtn).toHaveAttribute('aria-pressed', 'false');
      expect(weekBtn).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(monthBtn);
      expect(weekBtn).toHaveAttribute('aria-pressed', 'false');
      expect(monthBtn).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(yearBtn);
      expect(monthBtn).toHaveAttribute('aria-pressed', 'false');
      expect(yearBtn).toHaveAttribute('aria-pressed', 'true');
    });

    it('updates panel timeframe labels according to active timeframe', () => {
      render(
        <FleetDistanceAnalyticsCard
          dailyMetrics={mockDailyMetrics}
          vehicles={mockVehicles}
          lastSeenMap={{}}
        />
      );

      // 1. Today: Comparison shows วันนี้, Trend defaults to 7 วันย้อนหลัง
      expect(screen.getByText('7 วันย้อนหลัง')).toBeInTheDocument();

      // 2. Week: Trend shows 7 วันย้อนหลัง
      fireEvent.click(screen.getByRole('button', { name: 'สัปดาห์' }));
      expect(screen.getByText('7 วันย้อนหลัง')).toBeInTheDocument();

      // 3. Month: Trend shows 30 วันย้อนหลัง
      fireEvent.click(screen.getByRole('button', { name: 'เดือน' }));
      expect(screen.getByText('30 วันย้อนหลัง')).toBeInTheDocument();

      // 4. Year: Trend shows 12 เดือนย้อนหลัง
      fireEvent.click(screen.getByRole('button', { name: 'ปี' }));
      expect(screen.getByText('12 เดือนย้อนหลัง')).toBeInTheDocument();
    });

    it('keeps both charts rendered when switching between timeframes', () => {
      render(
        <FleetDistanceAnalyticsCard
          dailyMetrics={mockDailyMetrics}
          vehicles={mockVehicles}
          lastSeenMap={{}}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'สัปดาห์' }));
      expect(screen.getByText(/ระยะทางรถแต่ละคัน/i)).toBeInTheDocument();
      expect(screen.getByText(/ปริมาณระยะทางสะสมของกองรถ/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'เดือน' }));
      expect(screen.getByText(/ระยะทางรถแต่ละคัน/i)).toBeInTheDocument();
      expect(screen.getByText(/ปริมาณระยะทางสะสมของกองรถ/i)).toBeInTheDocument();
    });

    it('fetches 30-day records on demand when switching to month and caches the result', async () => {
      const mock30DayRecords = [
        { vehicle_id: 'BUS-01', date: '2026-10-25', total_distance_km: 60.0 },
        { vehicle_id: 'BUS-02', date: '2026-10-26', total_distance_km: 40.0 },
      ];
      const fetchSpy = vi
        .spyOn(historicalService, 'fetchTimeframeVehicleMetrics')
        .mockResolvedValue(mock30DayRecords);

      render(
        <FleetDistanceAnalyticsCard
          dailyMetrics={mockDailyMetrics}
          vehicles={mockVehicles}
          lastSeenMap={{}}
        />
      );

      // Switch to 'month'
      fireEvent.click(screen.getByRole('button', { name: 'เดือน' }));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith('month', expect.anything());
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Switch to 'week' and back to 'month' - should use cache and not fetch again
      fireEvent.click(screen.getByRole('button', { name: 'สัปดาห์' }));
      fireEvent.click(screen.getByRole('button', { name: 'เดือน' }));

      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('fetches 12-month records on demand when switching to year and updates vehicle comparison benchmark', async () => {
      // BUS-01: today (45) + past 100 = 145 km
      // BUS-02: today (35) + past 50 = 85 km
      // Average fleet = (145 + 85) / 2 = 115.0 km
      const mock12MonthRecords = [
        { vehicle_id: 'BUS-01', date: '2026-06-15', total_distance_km: 100.0 },
        { vehicle_id: 'BUS-02', date: '2026-06-15', total_distance_km: 50.0 },
      ];
      const fetchSpy = vi
        .spyOn(historicalService, 'fetchTimeframeVehicleMetrics')
        .mockResolvedValue(mock12MonthRecords);

      render(
        <FleetDistanceAnalyticsCard
          dailyMetrics={mockDailyMetrics}
          vehicles={mockVehicles}
          lastSeenMap={{}}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'ปี' }));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith('year', expect.anything());
      });

      // Benchmark text should reflect updated fleet average: (145 + 85) / 2 = 115.0 km
      await waitFor(() => {
        expect(screen.getByText(/ค่าเฉลี่ยฟลีต \(115\.0 km\)/i)).toBeInTheDocument();
      });
    });

    it('uses past7DayRecords for week cache without making an external fetch', () => {
      const mockPast7DayRecords = [
        { vehicle_id: 'BUS-01', date: '2026-11-04', total_distance_km: 20.0 },
      ];
      const fetchSpy = vi.spyOn(historicalService, 'fetchTimeframeVehicleMetrics');

      render(
        <FleetDistanceAnalyticsCard
          dailyMetrics={mockDailyMetrics}
          vehicles={mockVehicles}
          lastSeenMap={{}}
          past7DayRecords={mockPast7DayRecords}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'สัปดาห์' }));
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});
