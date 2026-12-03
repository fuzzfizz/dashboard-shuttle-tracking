import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DailyDistanceTable, LicensePlateBadge, formatDistanceKm } from '../DailyDistanceTable';
import { DailyMetricsMap } from '../../types/metrics';
import { FleetMap } from '../../types/telemetry';

describe('DailyDistanceTable', () => {
  it('renders empty state when no vehicles are available', () => {
    render(
      <DailyDistanceTable
        dailyMetrics={{}}
        vehicles={{}}
        lastSeenMap={{}}
        selectedVehicleId={null}
        onOpenVehicleMap={vi.fn()}
      />
    );
    expect(screen.getByText(/ยังไม่มีบันทึกระยะทางวันนี้|no distance recorded today/i)).toBeInTheDocument();
  });

  it('renders vehicle list with daily distance and triggers onOpenVehicleMap when clicked', () => {
    const handleOpenMap = vi.fn();
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 18.5,
        max_speed_kmh: 45,
        avg_speed_kmh: 25,
        active_minutes: 60,
        last_updated_at: new Date().toISOString(),
      },
    };
    const vehicles: FleetMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        lat: 13.75,
        lng: 100.5,
        speed: 30,
        timestamp: Date.now(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={vehicles}
        lastSeenMap={{ 'EV-01': Date.now() }}
        selectedVehicleId={null}
        onOpenVehicleMap={handleOpenMap}
      />
    );

    expect(screen.getAllByText('EV-01').length).toBeGreaterThan(0);
    expect(screen.getAllByText('18.50 km').length).toBeGreaterThan(0);

    // Verify percent bar and percentage labels are NOT rendered
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.queryByText(/progress vs/i)).toBeNull();

    // Click open button
    const openBtn = screen.getByRole('button', { name: /open map for ev-01/i });
    fireEvent.click(openBtn);
    expect(handleOpenMap).toHaveBeenCalledWith('EV-01');
  });

  it('does not trigger onOpenVehicleMap when clicking desktop row, only on Open Map button', () => {
    const handleOpenMap = vi.fn();
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 18.5,
        max_speed_kmh: 45,
        avg_speed_kmh: 25,
        active_minutes: 60,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{ 'EV-01': Date.now() }}
        selectedVehicleId={null}
        onOpenVehicleMap={handleOpenMap}
      />
    );

    const row = screen.getByTestId('vehicle-row-EV-01');
    fireEvent.click(row);
    expect(handleOpenMap).not.toHaveBeenCalled();

    const openBtn = screen.getByRole('button', { name: /open map for ev-01/i });
    fireEvent.click(openBtn);
    expect(handleOpenMap).toHaveBeenCalledWith('EV-01');
  });

  it('defaults to sorting vehicles by highest distance with sort toggle removed', () => {
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 10.0,
        max_speed_kmh: 60,
        avg_speed_kmh: 20,
        active_minutes: 30,
        last_updated_at: new Date().toISOString(),
      },
      'EV-02': {
        vehicle_id: 'EV-02',
        date: '2026-10-26',
        total_distance_km: 35.0,
        max_speed_kmh: 40,
        avg_speed_kmh: 30,
        active_minutes: 90,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{}}
        selectedVehicleId={null}
        onOpenVehicleMap={vi.fn()}
      />
    );

    // Default: distance-desc (EV-02 first: 35km, EV-01 second: 10km)
    const vehicleItems = screen.getAllByTestId('vehicle-id-cell');
    expect(vehicleItems[0]).toHaveTextContent('EV-02');
    expect(vehicleItems[1]).toHaveTextContent('EV-01');

    // Confirms sort toggle button is removed from the toolbar
    expect(screen.queryByRole('button', { name: /toggle sort/i })).toBeNull();
    expect(screen.queryByText('ระยะทางมากสุด')).toBeNull();
  });

  it('filters vehicles by search query and status pills', () => {
    const now = 100000;
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 12.0,
        max_speed_kmh: 30,
        avg_speed_kmh: 20,
        active_minutes: 15,
        last_updated_at: new Date().toISOString(),
      },
      'shuttle-cm-02': {
        vehicle_id: 'shuttle-cm-02',
        date: '2026-10-26',
        total_distance_km: 5.0,
        max_speed_kmh: 25,
        avg_speed_kmh: 15,
        active_minutes: 10,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{
          'EV-01': now - 2000, // Live
          'shuttle-cm-02': now - 30000, // Offline
        }}
        selectedVehicleId={null}
        onOpenVehicleMap={vi.fn()}
        now={now}
      />
    );

    // Both vehicles initially present
    expect(screen.getAllByText('EV-01').length).toBeGreaterThan(0);
    expect(screen.getAllByText('shuttle-cm-02').length).toBeGreaterThan(0);

    // Filter by search query: "cm-02"
    const searchInput = screen.getByPlaceholderText(/search vehicle/i);
    fireEvent.change(searchInput, { target: { value: 'cm-02' } });

    expect(screen.queryByTestId('vehicle-row-EV-01')).toBeNull();
    expect(screen.getByTestId('vehicle-row-shuttle-cm-02')).toBeInTheDocument();

    // Clear search
    const clearBtn = screen.getByRole('button', { name: /clear search/i });
    fireEvent.click(clearBtn);
    expect(screen.getByTestId('vehicle-row-EV-01')).toBeInTheDocument();

    // Filter by status dropdown: Online (only EV-01 should be visible)
    const statusMenuBtn = screen.getByRole('button', { name: /filter by status/i });
    fireEvent.click(statusMenuBtn);

    const liveOption = screen.getByRole('button', { name: /online/i });
    fireEvent.click(liveOption);
    expect(screen.getByTestId('vehicle-row-EV-01')).toBeInTheDocument();
    expect(screen.queryByTestId('vehicle-row-shuttle-cm-02')).toBeNull();

    // Re-open status dropdown and select: Signal Lost (only shuttle-cm-02 should be visible)
    fireEvent.click(statusMenuBtn);
    const offlineOption = screen.getByRole('button', { name: /signal lost/i });
    fireEvent.click(offlineOption);
    expect(screen.queryByTestId('vehicle-row-EV-01')).toBeNull();
    expect(screen.getByTestId('vehicle-row-shuttle-cm-02')).toBeInTheDocument();
  });

  it('displays Online and Signal Lost statuses accurately based on lastSeen', () => {
    const now = 100000;
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 12.0,
        max_speed_kmh: 30,
        avg_speed_kmh: 20,
        active_minutes: 15,
        last_updated_at: new Date().toISOString(),
      },
      'EV-02': {
        vehicle_id: 'EV-02',
        date: '2026-10-26',
        total_distance_km: 5.0,
        max_speed_kmh: 25,
        avg_speed_kmh: 15,
        active_minutes: 10,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{
          'EV-01': now - 2000, // 2s ago (< 15s -> Live)
          'EV-02': now - 30000, // 30s ago (> 15s -> Signal Lost)
        }}
        selectedVehicleId={null}
        onOpenVehicleMap={vi.fn()}
        now={now}
      />
    );

    expect(screen.getAllByText(/Online/)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Signal Lost/)[0]).toBeInTheDocument();
  });

  it('renders vehicle count in header and does not render redundant total distance or max speed cards', () => {
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 12.5,
        max_speed_kmh: 42.0,
        avg_speed_kmh: 22.0,
        active_minutes: 65,
        last_updated_at: new Date().toISOString(),
      },
      'EV-02': {
        vehicle_id: 'EV-02',
        date: '2026-10-26',
        total_distance_km: 25.5,
        max_speed_kmh: 58.0,
        avg_speed_kmh: 30.0,
        active_minutes: 120,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{}}
        selectedVehicleId={null}
        onOpenVehicleMap={vi.fn()}
      />
    );

    // Header badge
    expect(screen.getByText(/2 คัน|2 vehicles/)).toBeInTheDocument();

    // Confirms total distance and max speed summary cards are removed
    expect(screen.queryByText('Total Distance')).toBeNull();
    expect(screen.queryByText('Max Speed')).toBeNull();
    expect(screen.queryByText('Tracked Shuttles')).toBeNull();

    // Table rows still display each vehicle's distance and last seen header
    expect(screen.getAllByText('12.50 km').length).toBeGreaterThan(0);
    expect(screen.getAllByText('25.50 km').length).toBeGreaterThan(0);
    expect(screen.getByRole('columnheader', { name: /last seen/i })).toBeInTheDocument();
  });

  it('handles mobile card clicks only via action button with accessible min-h-[44px] targets', () => {
    const handleOpenMap = vi.fn();
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 14.2,
        max_speed_kmh: 40,
        avg_speed_kmh: 25,
        active_minutes: 45,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{ 'EV-01': Date.now() }}
        selectedVehicleId={null}
        onOpenVehicleMap={handleOpenMap}
      />
    );

    const mobileCard = screen.getByTestId('mobile-vehicle-card-EV-01');
    expect(mobileCard.className).toContain('min-h-[44px]');
    // Clicking the card body should not trigger map open
    fireEvent.click(mobileCard);
    expect(handleOpenMap).not.toHaveBeenCalled();

    // Clicking the Open Map action button on the mobile card triggers map open
    const openBtn = screen.getByRole('button', { name: /view map for ev-01/i });
    expect(openBtn.className).toContain('min-h-[44px]');
    fireEvent.click(openBtn);
    expect(handleOpenMap).toHaveBeenCalledWith('EV-01');
  });

  it('renders mobile card with today distance and last seen without max speed', () => {
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 15.5,
        max_speed_kmh: 48.0,
        avg_speed_kmh: 24.0,
        active_minutes: 75,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{ 'EV-01': Date.now() }}
        selectedVehicleId={null}
        onOpenVehicleMap={vi.fn()}
      />
    );

    const mobileCard = screen.getByTestId('mobile-vehicle-card-EV-01');
    expect(mobileCard).toHaveTextContent('15.50 km');
    expect(mobileCard).toHaveTextContent(/Last Seen/);
    expect(mobileCard).not.toHaveTextContent('48.0 km/h');
  });

  it('renders license plate badge for vehicle ID in both desktop and mobile views', () => {
    const metrics: DailyMetricsMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        date: '2026-10-26',
        total_distance_km: 15.5,
        max_speed_kmh: 48.0,
        avg_speed_kmh: 24.0,
        active_minutes: 75,
        last_updated_at: new Date().toISOString(),
      },
    };

    render(
      <DailyDistanceTable
        dailyMetrics={metrics}
        vehicles={{}}
        lastSeenMap={{ 'EV-01': Date.now() }}
        selectedVehicleId="EV-01"
        onOpenVehicleMap={vi.fn()}
      />
    );

    // Both desktop row and mobile card should render LicensePlateBadge
    const badges = screen.getAllByTestId('license-plate-badge');
    expect(badges.length).toBeGreaterThanOrEqual(2);
    badges.forEach((badge) => {
      expect(badge).toHaveTextContent('EV-01');
      expect(badge).toHaveAttribute('title', 'License Plate: EV-01');
      expect(badge.className).toContain('border-[#4a7c0b]');
    });
  });

  describe('LicensePlateBadge', () => {
    it('renders normal unselected plate holder frame with top clip bar and bottom bezel', () => {
      render(<LicensePlateBadge plateNumber="1กก-9999" isSelected={false} />);
      const badge = screen.getByTestId('license-plate-badge');
      expect(badge).toHaveTextContent('1กก-9999');
      expect(badge.className).toContain('border-slate-900');
      expect(screen.getByTestId('license-plate-top-tab').className).toContain('bg-slate-900');
      expect(screen.getByTestId('license-plate-bottom-bar').className).toContain('bg-slate-900');
    });

    it('renders selected plate holder frame with brand olive green border, bars, and ring', () => {
      render(<LicensePlateBadge plateNumber="EV-CMU-01" isSelected={true} />);
      const badge = screen.getByTestId('license-plate-badge');
      expect(badge).toHaveTextContent('EV-CMU-01');
      expect(badge.className).toContain('border-[#4a7c0b]');
      expect(badge.className).toContain('ring-[#5c990e]/35');
      expect(screen.getByTestId('license-plate-top-tab').className).toContain('bg-[#4a7c0b]');
      expect(screen.getByTestId('license-plate-bottom-bar').className).toContain('bg-[#4a7c0b]');
    });
  });

  describe('Distance Unit Display (km only)', () => {
    it('formats distance strictly in km', () => {
      expect(formatDistanceKm(10)).toBe('10.00 km');
      expect(formatDistanceKm(18.5)).toBe('18.50 km');
    });

    it('renders distance in km without km/mile toggle controls', () => {
      const metrics: DailyMetricsMap = {
        'EV-01': {
          vehicle_id: 'EV-01',
          date: '2026-10-26',
          total_distance_km: 18.5,
          max_speed_kmh: 45,
          avg_speed_kmh: 25,
          active_minutes: 60,
          last_updated_at: new Date().toISOString(),
        },
      };

      render(
        <DailyDistanceTable
          dailyMetrics={metrics}
          vehicles={{}}
          lastSeenMap={{}}
          selectedVehicleId={null}
          onOpenVehicleMap={vi.fn()}
        />
      );

      expect(screen.getAllByText('18.50 km').length).toBeGreaterThan(0);
      expect(screen.queryByTestId('distance-unit-toggle')).toBeNull();
      expect(screen.queryByTestId('unit-mile-btn')).toBeNull();
    });
  });

  describe('Last Seen & Cross-Day Display (Task 2)', () => {
    it('renders "Last Seen" in table header instead of active time', () => {
      render(
        <DailyDistanceTable
          dailyMetrics={{}}
          vehicles={{ 'BUS-01': { vehicle_id: 'BUS-01', lat: 18.7, lng: 98.9, speed: 10, timestamp: Date.now() } }}
          lastSeenMap={{ 'BUS-01': Date.now() }}
          selectedVehicleId={null}
          onOpenVehicleMap={vi.fn()}
        />
      );

      expect(screen.getByRole('columnheader', { name: /last seen/i })).toBeInTheDocument();
      expect(screen.queryByRole('columnheader', { name: /active time/i })).toBeNull();
    });

    it('renders today time and "Just now" for vehicles updated recently today', () => {
      const now = new Date('2026-11-19T07:00:00Z').getTime(); // 14:00 Bangkok
      render(
        <DailyDistanceTable
          dailyMetrics={{}}
          vehicles={{ 'BUS-01': { vehicle_id: 'BUS-01', lat: 18.7, lng: 98.9, speed: 10, timestamp: now - 10000 } }}
          lastSeenMap={{ 'BUS-01': now - 10000 }}
          selectedVehicleId={null}
          onOpenVehicleMap={vi.fn()}
          now={now}
        />
      );

      expect(screen.getAllByText(/13:59|14:00/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Just now/i).length).toBeGreaterThan(0);
    });

    it('renders "No trips today" and contextual last seen when vehicle last reported yesterday', () => {
      const now = new Date('2026-11-19T07:00:00Z').getTime();
      const yesterday = new Date('2026-11-18T10:30:00Z').getTime(); // 17:30 Bangkok yesterday
      render(
        <DailyDistanceTable
          dailyMetrics={{}}
          vehicles={{ 'BUS-02': { vehicle_id: 'BUS-02', lat: 18.7, lng: 98.9, speed: 0, timestamp: yesterday } }}
          lastSeenMap={{ 'BUS-02': yesterday }}
          selectedVehicleId={null}
          onOpenVehicleMap={vi.fn()}
          now={now}
        />
      );

      expect(screen.getAllByText(/No trips today/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Last seen: Yesterday 17:30/i).length).toBeGreaterThan(0);
    });

    it('displays database license plate label and supports searching by license plate', () => {
      const now = 100000;
      const metrics: DailyMetricsMap = {
        'shuttle-01': {
          vehicle_id: 'shuttle-01',
          date: '2026-10-26',
          total_distance_km: 12.5,
          max_speed_kmh: 35,
          avg_speed_kmh: 22,
          active_minutes: 30,
          last_updated_at: new Date().toISOString(),
        },
        'shuttle-02': {
          vehicle_id: 'shuttle-02',
          date: '2026-10-26',
          total_distance_km: 8.0,
          max_speed_kmh: 30,
          avg_speed_kmh: 18,
          active_minutes: 20,
          last_updated_at: new Date().toISOString(),
        },
      };

      render(
        <DailyDistanceTable
          dailyMetrics={metrics}
          vehicles={{}}
          lastSeenMap={{ 'shuttle-01': now - 1000, 'shuttle-02': now - 1000 }}
          selectedVehicleId={null}
          onOpenVehicleMap={vi.fn()}
          vehicleLabels={{ 'shuttle-01': '30-1234 ชม' }}
          now={now}
        />
      );

      // Registered vehicle displays license plate; unregistered falls back to vehicle_id
      expect(screen.getAllByText('30-1234 ชม').length).toBeGreaterThan(0);
      expect(screen.getAllByText('shuttle-02').length).toBeGreaterThan(0);

      // Searching by license plate filters down to shuttle-01
      const searchInput = screen.getByPlaceholderText(/search vehicle/i);
      fireEvent.change(searchInput, { target: { value: '1234 ชม' } });
      expect(screen.getByTestId('vehicle-row-shuttle-01')).toBeInTheDocument();
      expect(screen.queryByTestId('vehicle-row-shuttle-02')).toBeNull();
    });

    it('renders Thai movement status labels (MOVING, NO_GPS, UNKNOWN) excluding IDLE/PARKED', () => {
      const now = 100000;
      const vehicles: FleetMap = {
        'CAR001': {
          vehicle_id: 'CAR001',
          lat: 18.79,
          lng: 98.95,
          speed: 40,
          gps_fix: true,
          movement: 'MOVING',
          timestamp: now - 1000,
        },
        'CAR002': {
          vehicle_id: 'CAR002',
          lat: 18.79,
          lng: 98.95,
          speed: 0,
          gps_fix: false,
          movement: 'NO_GPS',
          timestamp: now - 1000,
        },
        'CAR003': {
          vehicle_id: 'CAR003',
          lat: 18.79,
          lng: 98.95,
          speed: 0,
          gps_fix: true,
          movement: 'PARKED',
          timestamp: now - 1000,
        },
      };

      render(
        <DailyDistanceTable
          dailyMetrics={{}}
          vehicles={vehicles}
          lastSeenMap={{ 'CAR001': now - 1000, 'CAR002': now - 1000, 'CAR003': now - 1000 }}
          selectedVehicleId={null}
          onOpenVehicleMap={vi.fn()}
          now={now}
        />
      );

      expect(screen.getAllByText(/รถกำลังเคลื่อนที่/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/ไม่สามารถระบุพิกัด GPS/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/ไม่สามารถระบุสถานะรถ/).length).toBeGreaterThan(0);
      expect(screen.queryByText(/IDLE|PARKED/)).toBeNull();
    });
  });
});
