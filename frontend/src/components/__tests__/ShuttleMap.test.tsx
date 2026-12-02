import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import L from 'leaflet';
import { ShuttleMap, escapeHtml, createVehicleIcon, tileUrl, tileAttribution, LONGDO_MAP_CONFIG } from '../ShuttleMap';
import { FleetMap } from '../../types/telemetry';
import { VehicleTrip } from '../../types/trip';

describe('ShuttleMap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses Longdo Map as the primary tile provider', () => {
    expect(tileUrl).toContain('ms.longdo.com');
    expect(tileUrl).toContain('proj=epsg3857');
    expect(tileAttribution).toContain('Longdo Map');
    expect(LONGDO_MAP_CONFIG.id).toBe('longdomap');
  });

  it('renders map container without crashing', () => {
    const { container } = render(<ShuttleMap vehicles={{}} selectedVehicleId={null} />);
    expect(container.querySelector('.leaflet-container')).not.toBeNull();
  });

  it('renders with multiple vehicles provided', () => {
    const vehicles: FleetMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        lat: 13.7563,
        lng: 100.5018,
        speed: 25.5,
        heading: 90,
        timestamp: 1713600000000,
      },
      'EV-02': {
        vehicle_id: 'EV-02',
        lat: 13.7600,
        lng: 100.5100,
        speed: 15.0,
        heading: 180,
        timestamp: 1713600000000,
      },
    };
    const { container } = render(
      <ShuttleMap vehicles={vehicles} selectedVehicleId={null} onSelectVehicle={vi.fn()} />
    );
    expect(container.querySelector('.leaflet-container')).not.toBeNull();
  });

  it('maintains backward compatibility with telemetry prop', () => {
    const telemetry = {
      vehicle_id: 'EV-01',
      lat: 13.7563,
      lng: 100.5018,
      speed: 25.5,
      heading: 90,
      timestamp: 1713600000000,
    };
    const { container } = render(<ShuttleMap telemetry={telemetry} />);
    expect(container.querySelector('.leaflet-container')).not.toBeNull();
  });

  it('safely escapes special characters in escapeHtml to prevent DOM XSS', () => {
    expect(escapeHtml('&<>"\'')).toBe('&amp;&lt;&gt;&quot;&#39;');
    expect(escapeHtml('shuttle-01')).toBe('shuttle-01');
  });

  it('properly escapes vehicle ID badge to protect against DOM XSS', () => {
    const xssPayload = '<img src=x onerror=alert(1)>';
    const icon = createVehicleIcon(0, false, xssPayload, true);
    expect(icon.options.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(icon.options.html).not.toContain('<img src=x onerror=alert(1)>');

    const vehicles: FleetMap = {
      [xssPayload]: {
        vehicle_id: xssPayload,
        lat: 13.7563,
        lng: 100.5018,
        speed: 20,
        heading: 0,
        timestamp: Date.now(),
      },
    };
    const { container } = render(<ShuttleMap vehicles={vehicles} />);
    expect(container.innerHTML).not.toContain('<img src=x onerror=alert(1)>');
  });

  it('creates shuttle van icon with headlight beam, van body, and non-rotating vehicle id badge', () => {
    const icon = createVehicleIcon(90, true, 'VAN-01', true);
    expect(icon.options.className).toBe('custom-vehicle-marker');
    expect(icon.options.iconSize).toEqual([52, 52]);
    expect(icon.options.iconAnchor).toEqual([26, 26]);

    const html = icon.options.html as string;
    expect(html).toContain('VAN-01');
    expect(html).toContain('rotate(90deg)');
    // Headlight beam / van indicators
    expect(html).toContain('headlight-beam');
    expect(html).toContain('shuttle-van-body');
  });

  it('renders top-down Pharmacy CMU shuttle van sprite icon with offline grayscale support', () => {
    const icon = createVehicleIcon(45, false, 'EV-01', true);
    const html = icon.options.html as string;

    expect(html).toContain('shuttle-van-body');
    expect(html).toContain('shuttle-van-sprite');
    expect(html).toContain('headlight-beam');
    expect(html).toContain('<img');
    // Interactive hover wrapper container
    expect(html).toContain('vehicle-marker-inner');
    expect(html).toContain('cursor: pointer');
    expect(html).toContain('transition: transform');

    const offlineIcon = createVehicleIcon(45, false, 'EV-01', false);
    expect(offlineIcon.options.html).toContain('grayscale(100%)');
  });

  it('renders vehicle name in a rounded license plate holder frame with top clip bar, bottom lip, and downward pointer arrow', () => {
    const thaiPlate = '1กข 9999';
    const icon = createVehicleIcon(0, false, thaiPlate, true);
    const html = icon.options.html as string;

    expect(html).toContain('vehicle-license-plate');
    expect(html).toContain('1กข 9999');
    // License plate holder design cues: white plate background, rounded border, top center tab, full bottom lip
    expect(html).toContain('background: #ffffff');
    expect(html).toContain('border: 2px solid #0f172a');
    expect(html).toContain('border-radius: 5px');
    expect(html).toContain('plate-top-tab');
    expect(html).toContain('plate-bottom-bar');
    // Contains downward pointer arrow connecting badge to vehicle
    expect(html).toContain('plate-pointer');
    expect(html).toContain('fill="#0f172a"');
    expect(html).toContain('stroke="#0f172a"');
  });

  it('highlights license plate frame and downward pointer with glowing accent when selected', () => {
    const selectedIcon = createVehicleIcon(0, true, 'VAN-01', true);
    const html = selectedIcon.options.html as string;

    expect(html).toContain('vehicle-license-plate');
    expect(html).toContain('0 0 0 2px #5c990e');
    expect(html).toContain('2px solid #4a7c0b');
    expect(html).toContain('plate-top-tab');
    expect(html).toContain('plate-bottom-bar');
    expect(html).toContain('plate-pointer');
    expect(html).toContain('fill="#4a7c0b"');
    expect(html).toContain('stroke="#4a7c0b"');
  });

  it('dims marker styling and disables pulse animation when vehicle is offline', () => {
    const onlineIcon = createVehicleIcon(90, false, 'EV-01', true);
    expect(onlineIcon.options.html).toContain('animation: pulse');
    expect(onlineIcon.options.html).toContain('opacity: 1');
    expect(onlineIcon.options.html).toContain('headlight-beam');

    const offlineIcon = createVehicleIcon(90, false, 'EV-01', false);
    expect(offlineIcon.options.html).not.toContain('animation: pulse');
    expect(offlineIcon.options.html).toContain('opacity: 0.6');
    expect(offlineIcon.options.html).not.toContain('headlight-beam');

    // Selected vehicle offline
    const selectedOfflineIcon = createVehicleIcon(90, true, 'EV-01', false);
    expect(selectedOfflineIcon.options.html).not.toContain('animation: pulse');
    expect(selectedOfflineIcon.options.html).toContain('opacity: 0.6');
  });

  it('stabilizes camera in overview mode and prevents fitBounds thrashing', () => {
    const fitBoundsSpy = vi.spyOn(L.Map.prototype, 'fitBounds').mockImplementation(() => ({} as any));
    const panToSpy = vi.spyOn(L.Map.prototype, 'panTo').mockImplementation(() => ({} as any));

    const fleetA: FleetMap = {
      'EV-01': { vehicle_id: 'EV-01', lat: 13.75, lng: 100.5, speed: 20, timestamp: 1000 },
      'EV-02': { vehicle_id: 'EV-02', lat: 13.76, lng: 100.51, speed: 25, timestamp: 1000 },
    };

    // 1. Initial mount with 2 vehicles triggers fitBounds once
    const { rerender } = render(<ShuttleMap vehicles={fleetA} selectedVehicleId={null} />);
    expect(fitBoundsSpy).toHaveBeenCalledTimes(1);

    // 2. Continuous telemetry packet with unchanged vehicle count in overview mode:
    // Should NOT trigger fitBounds again
    const fleetAUpdated: FleetMap = {
      'EV-01': { vehicle_id: 'EV-01', lat: 13.7505, lng: 100.5005, speed: 22, timestamp: 2000 },
      'EV-02': { vehicle_id: 'EV-02', lat: 13.7605, lng: 100.5105, speed: 27, timestamp: 2000 },
    };
    rerender(<ShuttleMap vehicles={fleetAUpdated} selectedVehicleId={null} />);
    expect(fitBoundsSpy).toHaveBeenCalledTimes(1);

    // 3. User switches to Focus Mode on EV-01: triggers panTo with initial focus duration 1.0
    rerender(<ShuttleMap vehicles={fleetAUpdated} selectedVehicleId="EV-01" />);
    expect(panToSpy).toHaveBeenCalledWith([13.7505, 100.5005], { animate: true, duration: 1.0 });

    // 4. Focus Mode same coordinates: panTo not called again
    const panToCount = panToSpy.mock.calls.length;
    rerender(<ShuttleMap vehicles={fleetAUpdated} selectedVehicleId="EV-01" />);
    expect(panToSpy).toHaveBeenCalledTimes(panToCount);

    // 4.5. Subsequent telemetry update for focused EV-01 with 5s timeDelta:
    // Synchronizes camera pan duration with vehicle movement (5.0s, easeLinearity: 0.1)
    const fleetAProgressed: FleetMap = {
      ...fleetAUpdated,
      'EV-01': { vehicle_id: 'EV-01', lat: 13.7510, lng: 100.5010, speed: 25, timestamp: 7000 },
    };
    rerender(<ShuttleMap vehicles={fleetAProgressed} selectedVehicleId="EV-01" />);
    expect(panToSpy).toHaveBeenLastCalledWith([13.7510, 100.5010], {
      animate: true,
      duration: 5.0,
      easeLinearity: 0.1,
    });

    // 5. User switches from Focus Mode back to Overview Mode: triggers fitBounds
    rerender(<ShuttleMap vehicles={fleetAUpdated} selectedVehicleId={null} />);
    expect(fitBoundsSpy).toHaveBeenCalledTimes(2);

    // 6. Fleet size changes (vehicle added): triggers fitBounds
    const fleetB: FleetMap = {
      ...fleetAUpdated,
      'EV-03': { vehicle_id: 'EV-03', lat: 13.77, lng: 100.52, speed: 18, timestamp: 2000 },
    };
    rerender(<ShuttleMap vehicles={fleetB} selectedVehicleId={null} />);
    expect(fitBoundsSpy).toHaveBeenCalledTimes(3);

    fitBoundsSpy.mockRestore();
    panToSpy.mockRestore();
  });

  it('calls map.invalidateSize when isFullscreen prop changes or window resizes', async () => {
    const invalidateSizeSpy = vi.spyOn(L.Map.prototype, 'invalidateSize').mockImplementation(() => ({} as any));

    const { rerender } = render(<ShuttleMap vehicles={{}} isFullscreen={false} />);

    // Toggle fullscreen prop
    rerender(<ShuttleMap vehicles={{}} isFullscreen={true} />);

    // Wait for the scheduled timeout
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(invalidateSizeSpy).toHaveBeenCalled();

    // Trigger window resize event
    window.dispatchEvent(new Event('resize'));
    expect(invalidateSizeSpy).toHaveBeenCalledTimes(2);

    invalidateSizeSpy.mockRestore();
  });

  it('zooms in and flies to focused vehicle when transitioning to fullscreen', async () => {
    const flyToSpy = vi.spyOn(L.Map.prototype, 'flyTo').mockImplementation(() => ({} as any));
    const vehicles: FleetMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        lat: 18.7883,
        lng: 98.9853,
        speed: 20,
        heading: 90,
        timestamp: Date.now(),
      },
    };

    const { rerender } = render(
      <ShuttleMap vehicles={vehicles} selectedVehicleId={null} isFullscreen={false} />
    );

    // Simulate clicking "เปิดแผนที่": sets selectedVehicleId to EV-01 and isFullscreen to true
    rerender(
      <ShuttleMap vehicles={vehicles} selectedVehicleId="EV-01" isFullscreen={true} />
    );

    // Wait for resize invalidation timer
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(flyToSpy).toHaveBeenCalledWith(
      [18.7883, 98.9853],
      expect.any(Number),
      { duration: 0.6 }
    );
    const zoomArg = flyToSpy.mock.calls[0][1];
    expect(zoomArg).toBeGreaterThanOrEqual(16);

    flyToSpy.mockRestore();
  });

  it('displays a friendly notice when selected vehicle has no GPS location data', () => {
    const { getByText } = render(
      <ShuttleMap vehicles={{}} selectedVehicleId="UNKNOWN-01" />
    );
    expect(getByText(/No GPS coordinates recorded for UNKNOWN-01/i)).toBeInTheDocument();
  });

  it('renders MapRecenterButton and recenters map to focused vehicle on click', () => {
    const flyToSpy = vi.spyOn(L.Map.prototype, 'flyTo').mockImplementation(() => ({} as any));
    const vehicles: FleetMap = {
      'BUS-01': {
        vehicle_id: 'BUS-01',
        lat: 18.7900,
        lng: 98.9800,
        speed: 20,
        heading: 0,
        timestamp: Date.now(),
      },
    };

    const { getByTestId } = render(
      <ShuttleMap vehicles={vehicles} selectedVehicleId="BUS-01" />
    );

    const recenterBtn = getByTestId('map-recenter-button');
    expect(recenterBtn).toBeInTheDocument();
    expect(recenterBtn.textContent).toBe('');
    expect(recenterBtn).toHaveAttribute('aria-label', 'Center map on BUS-01');

    recenterBtn.click();
    expect(flyToSpy).toHaveBeenCalledWith([18.7900, 98.9800], expect.any(Number), { duration: 0.8 });

    flyToSpy.mockRestore();
  });

  it('renders icon-only MapRecenterButton with Reset View label in overview mode when fleet is empty', () => {
    const { getByTestId } = render(
      <ShuttleMap vehicles={{}} selectedVehicleId={null} />
    );

    const recenterBtn = getByTestId('map-recenter-button');
    expect(recenterBtn).toBeInTheDocument();
    expect(recenterBtn.textContent).toBe('');
    expect(recenterBtn).toHaveAttribute('aria-label', 'Reset View');
  });

  it('renders icon-only MapRecenterButton with Fit All aria-label in overview mode and fits bounds on click', () => {
    const fitBoundsSpy = vi.spyOn(L.Map.prototype, 'fitBounds').mockImplementation(() => ({} as any));
    const now = Date.now();
    const vehicles: FleetMap = {
      'BUS-01': { vehicle_id: 'BUS-01', lat: 18.79, lng: 98.98, speed: 20, timestamp: now },
      'BUS-02': { vehicle_id: 'BUS-02', lat: 18.80, lng: 98.99, speed: 25, timestamp: now },
    };

    const { getByTestId } = render(
      <ShuttleMap
        vehicles={vehicles}
        lastSeenMap={{ 'BUS-01': now, 'BUS-02': now }}
        now={now}
        selectedVehicleId={null}
      />
    );

    const recenterBtn = getByTestId('map-recenter-button');
    expect(recenterBtn.textContent).toBe('');
    expect(recenterBtn).toHaveAttribute('aria-label', 'Fit All (2)');

    recenterBtn.click();
    expect(fitBoundsSpy).toHaveBeenCalled();
    fitBoundsSpy.mockRestore();
  });

  it('renders TripRouteOverlay when active vehicle has an assigned trip', () => {
    const mockTrip: VehicleTrip = {
      vehicleId: 'BUS-01',
      pickup: { lat: 18.788, lng: 98.985 },
      dropoff: { lat: 18.790, lng: 98.990 },
      plannedPath: [[18.788, 98.985], [18.790, 98.990]],
      createdAt: Date.now(),
    };

    render(
      <ShuttleMap
        vehicles={{
          'BUS-01': { vehicle_id: 'BUS-01', lat: 18.79, lng: 98.98, speed: 20, timestamp: Date.now() },
        }}
        selectedVehicleId="BUS-01"
        activeTrip={mockTrip}
      />
    );

    expect(screen.getByTestId('planned-route-polyline')).toBeInTheDocument();
  });

  it('renders actualPath polyline when actualPath is provided', () => {
    render(
      <ShuttleMap
        vehicles={{
          'BUS-01': { vehicle_id: 'BUS-01', lat: 18.79, lng: 98.98, speed: 20, timestamp: Date.now() },
        }}
        selectedVehicleId="BUS-01"
        actualPath={[
          [18.788, 98.985],
          [18.789, 98.987],
        ]}
      />
    );

    expect(screen.getByTestId('actual-path-polyline')).toBeInTheDocument();
  });

  it('does not render route polylines when activeTrip and actualPath are not provided', () => {
    render(
      <ShuttleMap
        vehicles={{
          'BUS-01': { vehicle_id: 'BUS-01', lat: 18.79, lng: 98.98, speed: 20, timestamp: Date.now() },
        }}
        selectedVehicleId="BUS-01"
      />
    );

    expect(screen.queryByTestId('planned-route-polyline')).toBeNull();
    expect(screen.queryByTestId('actual-path-polyline')).toBeNull();
  });

  it('renders TripTestPanel floating toggle button when onStartTrip and vehicleIds are provided', () => {
    const onStartTripMock = vi.fn();
    render(
      <ShuttleMap
        vehicles={{
          'BUS-01': { vehicle_id: 'BUS-01', lat: 18.79, lng: 98.98, speed: 20, timestamp: Date.now() },
        }}
        selectedVehicleId="BUS-01"
        vehicleIds={['BUS-01']}
        onStartTrip={onStartTripMock}
      />
    );

    expect(screen.getByRole('button', { name: /route test/i })).toBeInTheDocument();
  });

  it('renders only the selected vehicle marker when selectedVehicleId is specified', () => {
    const vehicles: FleetMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        lat: 18.7883,
        lng: 98.9853,
        speed: 20,
        heading: 90,
        timestamp: Date.now(),
      },
      'EV-02': {
        vehicle_id: 'EV-02',
        lat: 18.7900,
        lng: 98.9800,
        speed: 15,
        heading: 180,
        timestamp: Date.now(),
      },
    };

    const { container } = render(
      <ShuttleMap vehicles={vehicles} selectedVehicleId="EV-01" />
    );

    // EV-01 should be present in marker inner html
    expect(container.innerHTML).toContain('EV-01');
    // EV-02 should NOT be rendered when focusing EV-01
    expect(container.innerHTML).not.toContain('EV-02');
  });

  it('renders all vehicles when selectedVehicleId is null (Overview Mode)', () => {
    const vehicles: FleetMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        lat: 18.7883,
        lng: 98.9853,
        speed: 20,
        heading: 90,
        timestamp: Date.now(),
      },
      'EV-02': {
        vehicle_id: 'EV-02',
        lat: 18.7900,
        lng: 98.9800,
        speed: 15,
        heading: 180,
        timestamp: Date.now(),
      },
    };

    const { container } = render(
      <ShuttleMap vehicles={vehicles} selectedVehicleId={null} />
    );

    expect(container.innerHTML).toContain('EV-01');
    expect(container.innerHTML).toContain('EV-02');
  });

  it('falls back to rendering all vehicles if selectedVehicleId is not in effectiveVehicles', () => {
    const vehicles: FleetMap = {
      'EV-01': {
        vehicle_id: 'EV-01',
        lat: 18.7883,
        lng: 98.9853,
        speed: 20,
        heading: 90,
        timestamp: Date.now(),
      },
    };

    const { container } = render(
      <ShuttleMap vehicles={vehicles} selectedVehicleId="UNKNOWN_BUS" />
    );

    expect(container.innerHTML).toContain('EV-01');
    expect(container.innerHTML).toContain('No GPS coordinates recorded for UNKNOWN_BUS yet');
  });

  it('renders custom license plate on marker while keeping SVG gradient ID tied to technical vehicle_id', () => {
    const icon = createVehicleIcon(90, true, 'shuttle-01', true, '30-1234 ชม');
    const html = icon.options.html as string;

    expect(html).toContain('30-1234 ชม');
    expect(html).toContain('headlight-glow-shuttle-01');
    expect(html).not.toContain('>shuttle-01<');
  });
});
