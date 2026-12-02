import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { App } from '../App';
import * as shuttleHook from '../hooks/useShuttleTelemetry';
import * as dailyMetricsHook from '../hooks/useDailyMetrics';
import * as tripRouteService from '../services/tripRouteService';

describe('App Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    window.history.pushState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('renders MapProviderTestLab when URL is /map-test', async () => {
    window.history.pushState({}, '', '/map-test');
    const { findByText } = render(<App />);
    expect(await findByText(/Map Provider Lab/i, {}, { timeout: 5000 })).toBeInTheDocument();
    window.history.pushState({}, '', '/');
  });

  it('renders default operational dashboard at / without any public map-test button', () => {
    window.history.pushState({}, '', '/');
    const { queryByText, getByText } = render(<App />);
    expect(getByText('Shuttle Tracking System')).toBeInTheDocument();
    // No public button pointing to map-test on main dashboard
    expect(queryByText(/Map Provider Lab/i)).toBeNull();
  });

  it('renders MapProviderTestLab when URL hash is #map-test', async () => {
    window.history.pushState({}, '', '/#map-test');
    const { findByText } = render(<App />);
    expect(await findByText(/Map Provider Lab/i, {}, { timeout: 5000 })).toBeInTheDocument();
    window.history.pushState({}, '', '/');
  });

  it('navigates back to dashboard when Back button is clicked in MapProviderTestLab', async () => {
    window.history.pushState({}, '', '/map-test');
    const { findByText, getByText, queryByText } = render(<App />);
    const backBtn = await findByText(/Back/i, {}, { timeout: 5000 });
    fireEvent.click(backBtn);
    expect(getByText('Shuttle Tracking System')).toBeInTheDocument();
    expect(queryByText(/Map Provider Lab/i)).toBeNull();
  });

  it('renders RouteCompareLab when URL is /route-compare or #route-compare', async () => {
    window.history.pushState({}, '', '/route-compare');
    const { findByText } = render(<App />);
    expect(await findByText(/Route Engine Comparison Lab/i, {}, { timeout: 5000 })).toBeInTheDocument();
    window.history.pushState({}, '', '/');
  });

  it('navigates back to dashboard when Back button is clicked in RouteCompareLab', async () => {
    window.history.pushState({}, '', '/route-compare');
    const { findByText, getByText, queryByText } = render(<App />);
    const backBtn = await findByText(/กลับสู่แดชบอร์ด/i, {}, { timeout: 5000 });
    fireEvent.click(backBtn);
    expect(getByText('Shuttle Tracking System')).toBeInTheDocument();
    expect(queryByText(/Route Engine Comparison Lab/i)).toBeNull();
  });

  it('renders top brand header, clean full-width map, and daily distance table without Fleet Status clutter', () => {
    const { container } = render(<App />);
    expect(screen.getByText('Shuttle Tracking System')).toBeInTheDocument();
    expect(screen.getByText('ระบบติดตามตำแหน่งและระยะทางเดินรถ')).toBeInTheDocument();
    expect(screen.getByText('Live Map')).toBeInTheDocument();
    // Confirms Fleet Status panel, Longdo Map badge, and dev lab shortcut are not shown on main dashboard
    expect(screen.queryByText('Fleet Status')).toBeNull();
    expect(screen.queryByText('Longdo Map')).toBeNull();
    expect(screen.queryByText(/Route Compare Lab/i)).toBeNull();
    expect(container.querySelector('.leaflet-container')).not.toBeNull();
  });

  it('renders #fleet-analytics (DailyDistanceTable) before FleetDistanceAnalyticsCard below the live map', () => {
    const { container } = render(<App />);
    const analyticsSection = container.querySelector('#fleet-analytics');
    const analyticsCard = screen.getByRole('region', { name: /Fleet Mileage Analytics Card/i });

    expect(analyticsSection).toBeInTheDocument();
    expect(analyticsSection).toHaveClass('w-full');
    expect(screen.getByText('Daily Distance')).toBeInTheDocument();
    expect(analyticsCard).toBeInTheDocument();
    expect(screen.getByText('Distance Analytics')).toBeInTheDocument();
    expect(screen.getByText('Vehicle Comparison')).toBeInTheDocument();

    // Daily Distance table appears before Distance Analytics charts in DOM order
    expect(
      analyticsSection!.compareDocumentPosition(analyticsCard) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('does not render an analytics shortcut button in the header', () => {
    render(<App />);
    const header = screen.getByRole('banner');
    expect(within(header).queryByRole('button', { name: /analytics|สถิติ/i })).toBeNull();
  });

  it('renders compact map card with expand button and toggles fullscreen on click', () => {
    render(<App />);

    // Default compact mode: Expand button is visible
    const expandBtn = screen.getByRole('button', { name: /expand map to full screen/i });
    expect(expandBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /exit full screen/i })).not.toBeInTheDocument();

    // Click expand button to enter fullscreen
    fireEvent.click(expandBtn);

    // Fullscreen mode: Exit button is visible
    const exitBtn = screen.getByRole('button', { name: /exit full screen/i });
    expect(exitBtn).toBeInTheDocument();

    // Click exit button to return to compact mode
    fireEvent.click(exitBtn);
    expect(screen.getByRole('button', { name: /expand map to full screen/i })).toBeInTheDocument();
  });

  it('exits fullscreen mode when Escape key is pressed', () => {
    render(<App />);

    const expandBtn = screen.getByRole('button', { name: /expand map to full screen/i });
    fireEvent.click(expandBtn);
    expect(screen.getByRole('button', { name: /exit full screen/i })).toBeInTheDocument();

    // Press Escape key
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });

    // Should return to compact mode
    expect(screen.queryByRole('button', { name: /exit full screen/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /expand map to full screen/i })).toBeInTheDocument();
  });

  it('preserves the same map container DOM node across fullscreen toggle', () => {
    const { container } = render(<App />);
    const mapEl = container.querySelector('.leaflet-container');
    expect(mapEl).not.toBeNull();

    // Toggle to fullscreen
    const expandBtn = screen.getByRole('button', { name: /expand map to full screen/i });
    fireEvent.click(expandBtn);

    // Check map container DOM instance is preserved without remount
    const mapElAfter = container.querySelector('.leaflet-container');
    expect(mapElAfter).toBe(mapEl);

    // Toggle back to compact
    const exitBtn = screen.getByRole('button', { name: /exit full screen/i });
    fireEvent.click(exitBtn);

    const mapElFinal = container.querySelector('.leaflet-container');
    expect(mapElFinal).toBe(mapEl);
  });

  it('opens map in fullscreen mode when a vehicle row is clicked in DailyDistanceTable', () => {
    const testVehicle = {
      vehicle_id: 'EV-01',
      lat: 13.75,
      lng: 100.5,
      speed: 30,
      timestamp: Date.now(),
    };

    const setSelectedVehicleIdMock = vi.fn();

    vi.spyOn(shuttleHook, 'useShuttleTelemetry').mockReturnValue({
      status: 'connected',
      vehicles: {
        'EV-01': testVehicle,
      },
      lastSeenMap: { 'EV-01': Date.now() },
      selectedVehicleId: null,
      setSelectedVehicleId: setSelectedVehicleIdMock,
      telemetry: testVehicle,
      lastSeen: Date.now(),
      now: Date.now(),
    });

    vi.spyOn(dailyMetricsHook, 'useDailyMetrics').mockReturnValue({
      dailyMetrics: {
        'EV-01': {
          vehicle_id: 'EV-01',
          date: '2026-10-26',
          total_distance_km: 15.4,
          max_speed_kmh: 40,
          avg_speed_kmh: 20,
          active_minutes: 45,
          last_updated_at: new Date().toISOString(),
        },
      },
      totalFleetDistanceKm: 15.4,
      past7DayRecords: [],
      hourlyDistanceMap: {},
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<App />);

    // DailyDistanceTable displays EV-01 and 15.40 km
    expect(screen.getAllByText('EV-01').length).toBeGreaterThan(0);
    expect(screen.getAllByText('15.40 km').length).toBeGreaterThan(0);

    // Initially in compact mode
    expect(screen.queryByRole('button', { name: /exit full screen/i })).not.toBeInTheDocument();

    // Click "Open map for EV-01" button in the table row
    const openBtn = screen.getByRole('button', { name: /open map for ev-01/i });
    fireEvent.click(openBtn);

    // Map transitions to fullscreen and selects EV-01
    expect(setSelectedVehicleIdMock).toHaveBeenCalledWith('EV-01');
    expect(screen.getByRole('button', { name: /exit full screen/i })).toBeInTheDocument();
  });

  it('keeps fullscreen overview 100% clean without bottom HUD or Fleet Status when no vehicle is selected', () => {
    vi.spyOn(shuttleHook, 'useShuttleTelemetry').mockReturnValue({
      status: 'connected',
      vehicles: {},
      lastSeenMap: {},
      selectedVehicleId: null,
      setSelectedVehicleId: vi.fn(),
      telemetry: null as any,
      lastSeen: null,
      now: Date.now(),
    });

    render(<App />);

    // Enter fullscreen
    const expandBtn = screen.getByRole('button', { name: /expand map to full screen/i });
    fireEvent.click(expandBtn);

    // Verify exit button exists
    expect(screen.getByRole('button', { name: /exit full screen/i })).toBeInTheDocument();

    // Verify Fleet Status and bottom Telemetry HUD are completely absent for clean overview
    expect(screen.queryByText('Fleet Status')).toBeNull();
    expect(screen.queryByText(/Broker:/i)).toBeNull();
  });

  it('displays consumer-friendly vehicle card without broker jargon when a vehicle is focused in fullscreen', () => {
    const testVehicle = {
      vehicle_id: 'shuttle-cm-01',
      lat: 18.79,
      lng: 98.98,
      speed: 35.5,
      heading: 180,
      timestamp: Date.now(),
    };

    vi.spyOn(shuttleHook, 'useShuttleTelemetry').mockReturnValue({
      status: 'connected',
      vehicles: { 'shuttle-cm-01': testVehicle },
      lastSeenMap: { 'shuttle-cm-01': Date.now() },
      selectedVehicleId: 'shuttle-cm-01',
      setSelectedVehicleId: vi.fn(),
      telemetry: testVehicle,
      lastSeen: Date.now(),
      now: Date.now(),
    });

    vi.spyOn(dailyMetricsHook, 'useDailyMetrics').mockReturnValue({
      dailyMetrics: {
        'shuttle-cm-01': {
          vehicle_id: 'shuttle-cm-01',
          date: '2026-10-28',
          total_distance_km: 18.25,
          max_speed_kmh: 42,
          avg_speed_kmh: 25,
          active_minutes: 60,
          last_updated_at: new Date().toISOString(),
        },
      },
      totalFleetDistanceKm: 18.25,
      past7DayRecords: [],
      hourlyDistanceMap: {},
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<App />);

    // Enter fullscreen
    const expandBtn = screen.getByRole('button', { name: /expand map to full screen/i });
    fireEvent.click(expandBtn);

    // Shows vehicle ID, speed, today distance, moving status
    expect(screen.getAllByText('shuttle-cm-01').length).toBeGreaterThan(0);
    expect(screen.getByText('35.5')).toBeInTheDocument();
    expect(screen.getByText(/18.25/)).toBeInTheDocument();
    expect(screen.getByText('Moving')).toBeInTheDocument();

    // Confirms no broker technical jargon is shown
    expect(screen.queryByText(/Broker:/i)).toBeNull();
    expect(screen.queryByText('Fleet Status')).toBeNull();
  });

  it('enforces light theme and does not render theme toggle button in header', () => {
    localStorage.setItem('shuttle_theme', 'dark');
    render(<App />);
    expect(screen.queryByRole('button', { name: /switch to dark mode/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /switch to light mode/i })).toBeNull();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('renders "Dashboard" and "History" navigation tabs in the header', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main Navigation' });
    expect(within(nav).getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'History' })).toBeInTheDocument();
  });

  it('switches view to historical replay when "History" is clicked, and back to live view when "Dashboard" is clicked', () => {
    render(<App />);

    // Initially in live view (Dashboard tab)
    expect(screen.getByText('Live Map')).toBeInTheDocument();
    expect(screen.getByText('Daily Distance')).toBeInTheDocument();
    expect(screen.queryByLabelText(/select date/i)).toBeNull();

    // Click "History" tab
    const historyTab = screen.getByRole('button', { name: 'History' });
    fireEvent.click(historyTab);

    // Live view replaced by historical replay view
    expect(screen.queryByText('Live Map')).toBeNull();
    expect(screen.queryByText('Daily Distance')).toBeNull();
    expect(screen.getByLabelText(/select date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/select vehicle/i)).toBeInTheDocument();
    expect(screen.getByRole('slider')).toBeInTheDocument();

    // Click "Dashboard" tab to return
    const mainNav = screen.getByRole('navigation', { name: /main navigation/i });
    const dashboardTab = within(mainNav).getByRole('button', { name: 'Dashboard' });
    fireEvent.click(dashboardTab);

    // Live view elements restored
    expect(screen.getByText('Live Map')).toBeInTheDocument();
    expect(screen.getByText('Daily Distance')).toBeInTheDocument();
    expect(screen.queryByLabelText(/select date/i)).toBeNull();
  });

  it('renders route test button and records breadcrumbs without triggering route API on telemetry ticks (strict zero-loop compliance)', () => {
    const calculateTripRouteSpy = vi.spyOn(tripRouteService, 'calculateTripRoute');

    const testVehicle = {
      vehicle_id: 'BUS-01',
      lat: 18.7900,
      lng: 98.9800,
      speed: 25,
      timestamp: Date.now(),
    };

    const telemetryMock = {
      status: 'connected' as const,
      vehicles: { 'BUS-01': testVehicle },
      lastSeenMap: { 'BUS-01': Date.now() },
      selectedVehicleId: 'BUS-01',
      setSelectedVehicleId: vi.fn(),
      telemetry: testVehicle,
      lastSeen: Date.now(),
      now: Date.now(),
    };

    vi.spyOn(shuttleHook, 'useShuttleTelemetry').mockReturnValue(telemetryMock);

    const { rerender } = render(<App />);

    expect(screen.getByRole('button', { name: /route test/i })).toBeInTheDocument();
    expect(calculateTripRouteSpy).not.toHaveBeenCalled();

    // Simulate telemetry tick updates
    const updatedVehicle = {
      ...testVehicle,
      lat: 18.7905,
      lng: 98.9805,
      timestamp: Date.now() + 5000,
    };
    vi.spyOn(shuttleHook, 'useShuttleTelemetry').mockReturnValue({
      ...telemetryMock,
      vehicles: { 'BUS-01': updatedVehicle },
    });

    rerender(<App />);

    // Strict Zero-Loop Rule: Zero routing search API calls on telemetry tick updates
    expect(calculateTripRouteSpy).not.toHaveBeenCalled();
    calculateTripRouteSpy.mockRestore();
  });

  it('renders a return to overview button on inline map header when a vehicle is selected, and clicking it resets focus', () => {
    const setSelectedVehicleIdMock = vi.fn();
    vi.spyOn(shuttleHook, 'useShuttleTelemetry').mockReturnValue({
      status: 'connected',
      vehicles: {
        'EV-01': {
          vehicle_id: 'EV-01',
          lat: 18.7883,
          lng: 98.9853,
          speed: 20,
          heading: 90,
          timestamp: Date.now(),
        },
      },
      lastSeenMap: { 'EV-01': Date.now() },
      selectedVehicleId: 'EV-01',
      setSelectedVehicleId: setSelectedVehicleIdMock,
      telemetry: null as any,
      lastSeen: Date.now(),
      now: Date.now(),
    });

    render(<App />);

    const overviewBtn = screen.getByTestId('inline-overview-button');
    expect(overviewBtn).toBeInTheDocument();
    expect(overviewBtn).toHaveTextContent('EV-01');
    expect(overviewBtn).toHaveTextContent('All Vehicles');

    fireEvent.click(overviewBtn);
    expect(setSelectedVehicleIdMock).toHaveBeenCalledWith(null);
  });

  it('does not render route polyline when no vehicle is selected (initial overview mode)', () => {
    vi.spyOn(shuttleHook, 'useShuttleTelemetry').mockReturnValue({
      status: 'connected',
      vehicles: {
        'shuttle-test-01': {
          vehicle_id: 'shuttle-test-01',
          lat: 18.7883,
          lng: 98.9853,
          speed: 20,
          heading: 90,
          timestamp: Date.now(),
        },
      },
      lastSeenMap: { 'shuttle-test-01': Date.now() },
      selectedVehicleId: null,
      setSelectedVehicleId: vi.fn(),
      telemetry: null as any,
      lastSeen: Date.now(),
      now: Date.now(),
    });

    render(<App />);

    expect(screen.queryByTestId('planned-route-polyline')).toBeNull();
    expect(screen.queryByTestId('actual-path-polyline')).toBeNull();
  });
});
