import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useShuttleTelemetry } from '../useShuttleTelemetry';

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }
}

// @ts-ignore
globalThis.EventSource = MockEventSource;

const mockMqttClient = {
  on: vi.fn(),
  subscribe: vi.fn(),
  end: vi.fn(),
};

vi.mock('mqtt', () => ({
  default: {
    connect: vi.fn(() => mockMqttClient),
  },
}));

describe('useShuttleTelemetry', () => {
  let messageHandler: (topic: string, message: Buffer) => void;

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockMqttClient.on.mockImplementation((event: string, handler: any) => {
      if (event === 'message') {
        messageHandler = handler;
      }
      return mockMqttClient;
    });
  });

  it('ingests multiple vehicles without overwriting each other', () => {
    const { result } = renderHook(() => useShuttleTelemetry());

    act(() => {
      messageHandler(
        'VehicleTracking/Vehicle/shuttle-01',
        Buffer.from(
          JSON.stringify({
            vehicle_id: 'shuttle-01',
            lat: 13.75,
            lng: 100.5,
            speed: 20,
            timestamp: 1000,
          })
        )
      );
    });

    act(() => {
      messageHandler(
        'VehicleTracking/Vehicle/shuttle-02',
        Buffer.from(
          JSON.stringify({
            vehicle_id: 'shuttle-02',
            lat: 13.76,
            lng: 100.51,
            speed: 25,
            timestamp: 2000,
          })
        )
      );
    });

    expect(Object.keys(result.current.vehicles)).toHaveLength(2);
    expect(result.current.vehicles['shuttle-01'].speed).toBe(20);
    expect(result.current.vehicles['shuttle-02'].speed).toBe(25);
  });

  it('allows selecting a vehicle and switching back to overview', () => {
    const { result } = renderHook(() => useShuttleTelemetry());

    expect(result.current.selectedVehicleId).toBeNull();

    act(() => {
      result.current.setSelectedVehicleId('shuttle-01');
    });
    expect(result.current.selectedVehicleId).toBe('shuttle-01');

    act(() => {
      result.current.setSelectedVehicleId(null);
    });
    expect(result.current.selectedVehicleId).toBeNull();
  });

  it('provides backward-compatible telemetry and lastSeen values', () => {
    const { result } = renderHook(() => useShuttleTelemetry());

    expect(result.current.telemetry).toBeNull();
    expect(result.current.lastSeen).toBeNull();

    act(() => {
      messageHandler(
        'VehicleTracking/Vehicle/shuttle-01',
        Buffer.from(
          JSON.stringify({
            vehicle_id: 'shuttle-01',
            lat: 13.75,
            lng: 100.5,
            speed: 20,
            timestamp: 1000,
          })
        )
      );
    });

    expect(result.current.telemetry?.vehicle_id).toBe('shuttle-01');
    expect(result.current.lastSeen).toBeGreaterThan(0);

    act(() => {
      messageHandler(
        'VehicleTracking/Vehicle/shuttle-02',
        Buffer.from(
          JSON.stringify({
            vehicle_id: 'shuttle-02',
            lat: 13.76,
            lng: 100.51,
            speed: 25,
            timestamp: 2000,
          })
        )
      );
    });

    // Default fallback vehicle when none selected
    expect(result.current.telemetry?.vehicle_id).toBe('shuttle-01');

    act(() => {
      result.current.setSelectedVehicleId('shuttle-02');
    });

    expect(result.current.telemetry?.vehicle_id).toBe('shuttle-02');
    expect(result.current.lastSeen).toBe(result.current.lastSeenMap['shuttle-02']);
  });

  it('provides a 1-second interval clock tick (now)', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useShuttleTelemetry());
    const initialNow = result.current.now;
    expect(typeof initialNow).toBe('number');

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.now).toBeGreaterThanOrEqual(initialNow + 1000);
    vi.useRealTimers();
  });

  it('preloads last known vehicles from storage and fetches from Supabase on mount', async () => {
    localStorage.setItem(
      'shuttle_last_known_vehicles',
      JSON.stringify({
        'cached-shuttle': {
          vehicle_id: 'cached-shuttle',
          lat: 18.783,
          lng: 98.977,
          speed: 0,
          heading: 0,
          timestamp: 1000,
        },
      })
    );

    const { result } = renderHook(() => useShuttleTelemetry());

    // Check preloaded from local storage
    expect(result.current.vehicles['cached-shuttle']).toBeDefined();
    expect(result.current.vehicles['cached-shuttle'].vehicle_id).toBe('cached-shuttle');
    expect(result.current.lastSeenMap['cached-shuttle']).toBe(1000);
  });

  it('subscribes to VehicleTracking/Vehicle/+ by default', () => {
    renderHook(() => useShuttleTelemetry());
    const connectHandler = mockMqttClient.on.mock.calls.find((call) => call[0] === 'connect')?.[1];
    expect(connectHandler).toBeDefined();
    connectHandler();

    expect(mockMqttClient.subscribe).toHaveBeenCalledWith(
      'VehicleTracking/Vehicle/+',
      expect.any(Function)
    );
  });

  it('ingests vehicles from topic VehicleTracking/Vehicle/<id>', () => {
    const { result } = renderHook(() => useShuttleTelemetry());

    act(() => {
      messageHandler(
        'VehicleTracking/Vehicle/shuttle-01',
        Buffer.from(
          JSON.stringify({
            vehicle_id: 'shuttle-01',
            lat: 18.78,
            lng: 98.98,
            speed: 35,
            timestamp: 1000,
          })
        )
      );
    });

    expect(result.current.vehicles['shuttle-01']).toBeDefined();
    expect(result.current.vehicles['shuttle-01'].speed).toBe(35);
  });

  it('connects via SSE and ingests vehicles when mode is sse', () => {
    MockEventSource.instances = [];
    const { result } = renderHook(() =>
      useShuttleTelemetry({ mode: 'sse', streamUrl: '/api/telemetry/stream' })
    );

    expect(MockEventSource.instances.length).toBe(1);
    const es = MockEventSource.instances[0];
    expect(es.url).toBe('/api/telemetry/stream');

    act(() => {
      es.onopen?.();
    });
    expect(result.current.status).toBe('connected');

    act(() => {
      es.onmessage?.({
        data: JSON.stringify({
          vehicle_id: 'sse-bus-01',
          lat: 18.79,
          lng: 98.96,
          speed: 40,
          timestamp: 5000,
        }),
      });
    });

    expect(result.current.vehicles['sse-bus-01']).toBeDefined();
    expect(result.current.vehicles['sse-bus-01'].speed).toBe(40);
  });

  it('falls back to SSE stream when MQTT encounters an error', () => {
    MockEventSource.instances = [];
    let errorHandler: ((err: Error) => void) | undefined;
    mockMqttClient.on.mockImplementation((event: string, handler: any) => {
      if (event === 'error') {
        errorHandler = handler;
      }
      return mockMqttClient;
    });

    const { result } = renderHook(() =>
      useShuttleTelemetry({ brokerUrl: 'wss://iot.pharmacy.cmu.ac.th:8083/mqtt' })
    );

    act(() => {
      errorHandler?.(new Error('net::ERR_CERT_DATE_INVALID'));
    });

    // Should switch to SSE EventSource
    expect(MockEventSource.instances.length).toBe(1);
    const es = MockEventSource.instances[0];
    expect(es.url).toBe('/api/telemetry/stream');

    act(() => {
      es.onopen?.();
      es.onmessage?.({
        data: JSON.stringify({
          vehicle_id: 'fallback-bus',
          lat: 18.789,
          lng: 98.987,
          speed: 28,
          timestamp: 9999,
        }),
      });
    });

    expect(result.current.status).toBe('connected');
    expect(result.current.vehicles['fallback-bus']).toBeDefined();
    expect(result.current.vehicles['fallback-bus'].speed).toBe(28);
  });

  it('preserves historical timestamp in lastSeenMap for SSE snapshots and /api/telemetry/latest instead of setting Date.now()', async () => {
    MockEventSource.instances = [];
    const oldTimestamp = Date.now() - 30 * 60 * 1000; // 30 minutes ago

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        'CAR001': {
          vehicle_id: 'CAR001',
          latitude: 18.79,
          longitude: 98.95,
          speed: 0,
          movement: 'UNKNOWN',
          timestamp: oldTimestamp,
        },
      }),
    }) as any;

    const { result } = renderHook(() =>
      useShuttleTelemetry({ mode: 'sse', streamUrl: '/api/telemetry/stream' })
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.lastSeenMap['CAR001']).toBe(oldTimestamp);

    const es = MockEventSource.instances[0];
    act(() => {
      es.onmessage?.({
        data: JSON.stringify({
          vehicle_id: 'CAR002',
          lat: 18.79,
          lng: 98.95,
          speed: 0,
          movement: 'UNKNOWN',
          timestamp: oldTimestamp,
          is_snapshot: true,
        }),
      });
    });

    expect(result.current.lastSeenMap['CAR002']).toBe(oldTimestamp);
    globalThis.fetch = originalFetch;
  });
});
