/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MQTT_TOPIC?: string;
  readonly VITE_TELEMETRY_STREAM_URL?: string;
  readonly VITE_CARTO_API_KEY?: string;
  readonly VITE_TILE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
