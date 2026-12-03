import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { TelemetryHUD } from '../TelemetryHUD';

describe('TelemetryHUD', () => {
  it('renders connecting state when no telemetry received yet', () => {
    render(<TelemetryHUD telemetry={null} status="connecting" lastSeen={null} />);
    expect(screen.getByText('Connecting...')).toBeInTheDocument();
    expect(screen.getByText('Overview (0 online)')).toBeInTheDocument();
    expect(screen.getByText('Never')).toBeInTheDocument();
  });

  it('renders vehicle speed and ID when telemetry is provided', () => {
    const telemetry = {
      vehicle_id: 'shuttle-01',
      lat: 13.7563,
      lng: 100.5018,
      speed: 32.4,
      heading: 90,
      timestamp: Date.now(),
    };
    render(<TelemetryHUD telemetry={telemetry} status="connected" lastSeen={Date.now()} />);
    expect(screen.getByText('shuttle-01')).toBeInTheDocument();
    expect(screen.getByText('32.4')).toBeInTheDocument();
    expect(screen.getByText(/km\/h/i)).toBeInTheDocument();
    expect(screen.getByText('รถกำลังเคลื่อนที่')).toBeInTheDocument();
    // Heading is removed for passenger clarity
    expect(screen.queryByText('90°')).toBeNull();
    expect(screen.queryByText('Signal Lost')).toBeNull();
  });

  it('renders disconnected state appropriately', () => {
    render(<TelemetryHUD telemetry={null} status="disconnected" lastSeen={null} />);
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
    expect(screen.getByText('Overview (0 online)')).toBeInTheDocument();
  });

  it('renders last packet relative time correctly', () => {
    const pastTime = Date.now() - 5000;
    const telemetry = {
      vehicle_id: 'shuttle-02',
      lat: 13.7563,
      lng: 100.5018,
      speed: 0,
      heading: 180,
      timestamp: pastTime,
    };
    render(<TelemetryHUD telemetry={telemetry} status="connected" lastSeen={pastTime} />);
    expect(screen.getByText(/5s ago/i)).toBeInTheDocument();
    expect(screen.getByText('ไม่สามารถระบุสถานะรถ')).toBeInTheDocument();
  });

  it('displays NO_GPS status label when gps_fix is false or movement is NO_GPS', () => {
    const telemetry = {
      vehicle_id: 'CAR001',
      lat: 18.79,
      lng: 98.95,
      speed: 0,
      gps_fix: false,
      movement: 'NO_GPS',
      timestamp: Date.now(),
    };
    render(<TelemetryHUD telemetry={telemetry} status="connected" lastSeen={Date.now()} isOnline={true} />);
    expect(screen.getByText('ไม่สามารถระบุพิกัด GPS')).toBeInTheDocument();
  });

  it('formats hours and days cleanly for offline vehicles', () => {
    const twoHoursAgo = Date.now() - 2 * 3600 * 1000;
    const telemetry = {
      vehicle_id: 'shuttle-03',
      lat: 13.7563,
      lng: 100.5018,
      speed: 0,
      heading: 180,
      timestamp: twoHoursAgo,
    };
    render(<TelemetryHUD telemetry={telemetry} status="connected" lastSeen={twoHoursAgo} />);
    expect(screen.getByText(/2h ago/i)).toBeInTheDocument();
  });

  it('renders fleet overview mode with total vehicles', () => {
    render(
      <TelemetryHUD
        telemetry={null}
        status="connected"
        lastSeen={Date.now()}
        totalVehicles={2}
      />
    );
    expect(screen.getByText('Overview (2 online)')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getAllByText('--')).toHaveLength(1);
  });

  it('renders overview mode with calculated fleetStats and latest heartbeat', () => {
    const fleetStats = {
      totalVehicles: 3,
      onlineVehicles: 2,
      averageSpeed: 24.6,
    };
    const latestHeartbeat = Date.now() - 2000; // 2s ago

    render(
      <TelemetryHUD
        telemetry={null}
        status="connected"
        lastSeen={latestHeartbeat}
        fleetStats={fleetStats}
      />
    );

    expect(screen.getByText('Overview (2 online)')).toBeInTheDocument();
    expect(screen.getByText('24.6')).toBeInTheDocument();
    expect(screen.getByText('2s ago')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.queryByText('Signal Lost')).toBeNull();
  });

  it('renders Signal Lost badge when focused vehicle is offline', () => {
    const telemetry = {
      vehicle_id: 'shuttle-09',
      lat: 13.7563,
      lng: 100.5018,
      speed: 0,
      heading: 0,
      timestamp: Date.now() - 25000,
    };

    render(
      <TelemetryHUD
        telemetry={telemetry}
        status="connected"
        lastSeen={Date.now() - 25000}
        isOnline={false}
      />
    );

    expect(screen.getByText('shuttle-09')).toBeInTheDocument();
    expect(screen.getByText('Signal Lost')).toBeInTheDocument();
  });

  it('renders -- for speed when vehicle is offline instead of showing stale speed', () => {
    const telemetry = {
      vehicle_id: 'shuttle-offline-01',
      lat: 13.7563,
      lng: 100.5018,
      speed: 45.8,
      heading: 0,
      timestamp: Date.now() - 30000,
    };

    render(
      <TelemetryHUD
        telemetry={telemetry}
        status="connected"
        lastSeen={Date.now() - 30000}
        isOnline={false}
      />
    );

    // Must NOT display old stale 45.8 km/h speed
    expect(screen.queryByText('45.8')).toBeNull();
    expect(screen.getByText('--')).toBeInTheDocument();
  });

  it('applies custom className when provided', () => {
    const { container } = render(
      <TelemetryHUD
        telemetry={null}
        status="connected"
        lastSeen={null}
        className="custom-hud-class"
      />
    );
    expect(container.firstChild).toHaveClass('custom-hud-class');
  });

  it('renders daily distance in miles when distanceUnit is set to mile', () => {
    const telemetry = {
      vehicle_id: 'shuttle-01',
      lat: 13.7563,
      lng: 100.5018,
      speed: 25.0,
      heading: 0,
      timestamp: Date.now(),
    };

    render(
      <TelemetryHUD
        telemetry={telemetry}
        status="connected"
        lastSeen={Date.now()}
        dailyDistanceKm={18.5}
        distanceUnit="mile"
      />
    );

    // 18.5 km * 0.621371 = 11.50 mile
    expect(screen.getByText('11.50')).toBeInTheDocument();
    expect(screen.getByText('mile')).toBeInTheDocument();
  });

  it('displays vehicleLabel instead of raw vehicle_id when provided', () => {
    const telemetry = {
      vehicle_id: 'shuttle-01',
      lat: 13.7563,
      lng: 100.5018,
      speed: 25.0,
      heading: 0,
      timestamp: Date.now(),
    };

    render(
      <TelemetryHUD
        telemetry={telemetry}
        status="connected"
        lastSeen={Date.now()}
        vehicleLabel="30-1234 ชม"
      />
    );

    expect(screen.getByText('30-1234 ชม')).toBeInTheDocument();
    expect(screen.queryByText('shuttle-01')).toBeNull();
  });
});
