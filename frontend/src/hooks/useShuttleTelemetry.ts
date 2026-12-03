import { useEffect, useState } from 'react';
import mqtt, { MqttClient } from 'mqtt';
import { ConnectionStatus, FleetMap, TelemetryPayload, UseShuttleTelemetryOptions } from '../types/telemetry';
import { parseTelemetryPayload } from '../services/telemetryParser';
import {
  loadLastKnownVehicles,
  saveLastKnownVehicles,
  fetchLastKnownTelemetry,
} from '../services/telemetryStorage';

const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const DEFAULT_BROKER =
  import.meta.env.VITE_MQTT_BROKER_URL ||
  (typeof window !== 'undefined' && (!isLocalhost || window.location.protocol === 'https:')
    ? '/api/telemetry/stream'
    : 'ws://localhost:8083/mqtt');
const DEFAULT_TOPIC = import.meta.env.VITE_MQTT_TOPIC || 'VehicleTracking/Vehicle/+';
const DEFAULT_USERNAME = import.meta.env.VITE_MQTT_USERNAME;
const DEFAULT_PASSWORD = import.meta.env.VITE_MQTT_PASSWORD;
const DEFAULT_STREAM_URL = import.meta.env.VITE_TELEMETRY_STREAM_URL || '/api/telemetry/stream';

const isHttpOrRelativeUrl = (url: string) =>
  url.startsWith('http://') ||
  url.startsWith('https://') ||
  url.startsWith('/') ||
  url.includes('/api/telemetry');

export function useShuttleTelemetry(options: UseShuttleTelemetryOptions = {}) {
  const brokerUrl = options.brokerUrl || DEFAULT_BROKER;
  const topic = options.topic || DEFAULT_TOPIC;
  const username = options.username || DEFAULT_USERNAME;
  const password = options.password || DEFAULT_PASSWORD;
  const streamUrl = options.streamUrl || (isHttpOrRelativeUrl(brokerUrl) ? brokerUrl : DEFAULT_STREAM_URL);

  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [useSseFallback, setUseSseFallback] = useState(false);
  const [vehicles, setVehicles] = useState<FleetMap>(() => loadLastKnownVehicles());
  const [lastSeenMap, setLastSeenMap] = useState<Record<string, number>>(() => {
    const initial = loadLastKnownVehicles();
    const map: Record<string, number> = {};
    for (const [id, v] of Object.entries(initial)) {
      map[id] = v.timestamp || 0;
    }
    return map;
  });
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [now, setNow] = useState<number>(Date.now());

  // Ingestion handler shared between MQTT, SSE, and initial relay snapshots
  const handleIncomingTelemetry = (
    parsed: TelemetryPayload | null,
    opts?: { isSnapshot?: boolean }
  ) => {
    if (!parsed) return;
    const isSnapshot = Boolean(opts?.isSnapshot || parsed.is_snapshot);
    const currentNow = Date.now();
    const packetLastSeen = isSnapshot ? (parsed.timestamp || 0) : currentNow;

    setNow(currentNow);
    setVehicles((prev) => {
      const existing = prev[parsed.vehicle_id];
      if (isSnapshot && existing && (existing.timestamp || 0) > (parsed.timestamp || 0)) {
        return prev;
      }
      const cleanPayload = parsed.is_snapshot
        ? (() => {
            const { is_snapshot: _omit, ...rest } = parsed;
            return rest;
          })()
        : parsed;
      const updated = {
        ...prev,
        [parsed.vehicle_id]: cleanPayload,
      };
      saveLastKnownVehicles(updated);
      return updated;
    });
    setLastSeenMap((prev) => {
      const prevSeen = prev[parsed.vehicle_id] || 0;
      const nextSeen = isSnapshot ? Math.max(prevSeen, packetLastSeen) : packetLastSeen;
      if (prevSeen === nextSeen && prev[parsed.vehicle_id] !== undefined) {
        return prev;
      }
      return {
        ...prev,
        [parsed.vehicle_id]: nextSeen,
      };
    });
  };

  // Clock tick
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch last known telemetry from Supabase on mount
  useEffect(() => {
    let isMounted = true;

    // 1. Fetch latest telemetry snapshot from backend relay if available
    if (typeof fetch !== 'undefined') {
      fetch('/api/telemetry/latest')
        .then((res) => (res.ok ? res.json() : null))
        .then((latestFleet) => {
          if (!isMounted || !latestFleet || typeof latestFleet !== 'object') return;
          for (const raw of Object.values(latestFleet)) {
            const serialized = typeof raw === 'string' ? raw : JSON.stringify(raw);
            const parsed = parseTelemetryPayload(serialized);
            if (parsed) {
              handleIncomingTelemetry(parsed, { isSnapshot: true });
            }
          }
        })
        .catch(() => {});
    }

    // 2. Fetch last known telemetry from Supabase
    fetchLastKnownTelemetry().then((remoteFleet) => {
      if (!isMounted) return;
      if (remoteFleet && Object.keys(remoteFleet).length > 0) {
        setVehicles((prev) => {
          const merged: FleetMap = { ...prev };
          for (const [id, remote] of Object.entries(remoteFleet)) {
            const local = merged[id];
            if (!local || (remote.timestamp || 0) >= (local.timestamp || 0)) {
              merged[id] = remote;
            }
          }
          saveLastKnownVehicles(merged);
          return merged;
        });
        setLastSeenMap((prev) => {
          const next = { ...prev };
          for (const [id, v] of Object.entries(remoteFleet)) {
            if (!next[id] || v.timestamp > next[id]) {
              next[id] = v.timestamp;
            }
          }
          return next;
        });
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Real-time connection: SSE or MQTT
  const shouldUseSse =
    options.mode === 'sse' ||
    Boolean(options.streamUrl) ||
    isHttpOrRelativeUrl(brokerUrl) ||
    useSseFallback ||
    (typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      brokerUrl.startsWith('ws://localhost'));

  useEffect(() => {
    setStatus('connecting');

    if (shouldUseSse) {
      if (typeof EventSource === 'undefined') {
        console.warn('EventSource is not supported in this environment.');
        setStatus('error');
        return;
      }

      const eventSource = new EventSource(streamUrl);

      eventSource.onopen = () => {
        setStatus('connected');
      };

      eventSource.onmessage = (event) => {
        try {
          const raw = event.data;
          if (!raw || raw.startsWith(':')) return;
          const parsed = parseTelemetryPayload(raw);
          if (parsed) {
            handleIncomingTelemetry(parsed);
          }
        } catch (err) {
          console.warn('[SSE Stream] Failed to parse message:', err);
        }
      };

      eventSource.onerror = () => {
        if (eventSource.readyState === EventSource.CLOSED) {
          setStatus('disconnected');
        } else {
          // EventSource will auto-reconnect
          setStatus('connecting');
        }
      };

      return () => {
        eventSource.close();
      };
    }

    // Default: MQTT WebSocket client
    const client: MqttClient = mqtt.connect(brokerUrl, {
      clientId: `shuttle_web_${Math.random().toString(16).slice(2, 10)}`,
      clean: true,
      connectTimeout: 8000,
      reconnectPeriod: 3000,
      ...(username ? { username } : {}),
      ...(password ? { password } : {}),
    });

    client.on('connect', () => {
      setStatus('connected');
      client.subscribe(topic, (err) => {
        if (err) {
          console.error('MQTT subscribe error:', err);
          setStatus('error');
        }
      });
    });

    client.on('message', (msgTopic, message, packet: any) => {
      const parsed = parseTelemetryPayload(message.toString(), msgTopic);
      if (parsed) {
        handleIncomingTelemetry(parsed, { isSnapshot: Boolean(packet?.retain) });
      }
    });

    client.on('error', (err) => {
      console.error('MQTT client error:', err);
      if (!useSseFallback && typeof EventSource !== 'undefined') {
        console.warn('[Telemetry] MQTT connection failed, falling back to backend SSE stream...');
        setUseSseFallback(true);
      } else {
        setStatus('error');
      }
    });

    client.on('close', () => {
      if (!useSseFallback) {
        setStatus('disconnected');
      }
    });

    client.on('reconnect', () => {
      if (!useSseFallback) {
        setStatus('connecting');
      }
    });

    return () => {
      client.end(true);
    };
  }, [brokerUrl, topic, streamUrl, shouldUseSse, useSseFallback]);

  // Backward compatibility helper
  const selectedVehicle = selectedVehicleId ? vehicles[selectedVehicleId] || null : null;
  const fallbackVehicle = Object.values(vehicles)[0] || null;
  const telemetry: TelemetryPayload | null = selectedVehicle || fallbackVehicle;
  const lastSeen: number | null = telemetry ? lastSeenMap[telemetry.vehicle_id] || null : null;

  return {
    status,
    vehicles,
    lastSeenMap,
    selectedVehicleId,
    setSelectedVehicleId,
    telemetry,
    lastSeen,
    now,
  };
}
