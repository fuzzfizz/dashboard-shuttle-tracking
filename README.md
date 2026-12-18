# Shuttle Fleet Tracking Dashboard (Real-Time Hardware Gateway)

A public shuttle tracking dashboard. The backend receives GPS telemetry from MQTT, sends live updates to browsers over SSE, and saves the latest positions and daily metrics to Supabase.

---

## Quick Start

### 1. Run the All-in-One System Locally
```bash
npm install
npm run build
npm start
```
Open [http://localhost:3000](http://localhost:3000) for the web dashboard and health endpoint at [http://localhost:3000/health](http://localhost:3000/health).

### 2. Run the Frontend Development Server
```bash
npm run dev
```
Run `npm start` in a second terminal for live data. Vite proxies `/api` to the backend on port 3000.
Open [http://localhost:5173](http://localhost:5173) in your browser.

### 3. Deploy to Render
Deploy directly using Render Blueprint (`render.yaml`) or as a Node Web Service.
The Blueprint uses the Free plan for testing. Use an always-on service for production ingestion so the worker continues receiving MQTT packets while nobody has the dashboard open.

**Required Environment Variables on Render:**
| Variable | Description | Source |
| :--- | :--- | :--- |
| `SUPABASE_URL` | Supabase Project URL | Supabase Console > Project Settings > API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Service Role Secret Key (for Worker writes) | Supabase Console > Project Settings > API |
| `VITE_SUPABASE_ANON_KEY` | Supabase Anon Public Key (for Frontend reads) | Supabase Console > Project Settings > API |
| `MQTT_BROKER` | Private broker URL. The campus deployment can temporarily use `mqtt://iot.pharmacy.cmu.ac.th:1883`. | MQTT provider |
| `MQTT_USERNAME`, `MQTT_PASSWORD` | Dedicated subscriber credentials | MQTT provider |

The local default broker is `mqtt://localhost:1883`. The campus endpoint is a temporary exception while its TLS certificate is renewed. Other remote brokers require TLS and certificate verification. Set `MQTT_CA_CERT` to the CA PEM if the broker uses a private CA. Set `MQTT_CLIENT_ID` to a unique, stable worker identity to request a persistent MQTT session. A persistent subscriber session can queue eligible QoS 1 messages at the broker. The vehicle still needs its own offline storage to recover points captured while its connection is down.

`/health` checks that the web server is responding. `/ready` returns 503 until MQTT subscription and database checks are healthy. `/api/status` includes the last live GPS timestamp, last successful database write, and last database error.

Apply [migration 004](docs/migrations/004_restrict_telemetry_writes.sql) to an existing Supabase environment after verifying it in staging. It keeps public reads and limits writes through the Data API to the backend service role.

### 4. Test with the Simulator (Optional)
If your hardware is not yet powered on, run the test telemetry publisher:
```bash
cd tools
npm install
npm run simulate
```

---

## Configuration & Environment Variables

Copy `frontend/.env.example` to `frontend/.env` (or set in Vercel Environment Variables):

On Vercel, set `VITE_TELEMETRY_STREAM_URL` to the HTTPS URL of the running backend's `/api/telemetry/stream` endpoint. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for public database reads. Keep broker credentials and the Supabase service role key in the backend environment. Rotate any broker credentials previously used in a frontend build or checked into the repo.

---

## Hardware Configuration (ESP32 / GSM Module)

Configure your device firmware to publish telemetry to:
- **Broker Host:** `<YOUR_PRIVATE_BROKER_HOST>`
- **Port:** `8883` (TCP with TLS)
- **Topic:** `VehicleTracking/Vehicle/<VEHICLE_ID>`
- **Payload Format (JSON):**
```json
{
  "vehicle_id": "shuttle-01",
  "lat": 13.7563,
  "lng": 100.5018,
  "speed": 24.5,
  "heading": 90,
  "timestamp": 1729412400000
}
```

---

## Security & Privacy Notice

> [!WARNING]
> **Do not use public MQTT brokers for production or real-world passenger/vehicle tracking.**
> - Public test brokers (such as `broker.emqx.io` or `broker.hivemq.com`) are unencrypted/shared environments where anyone can view or publish data to public topics.
> - For production deployments:
>   1. Deploy a private MQTT broker (e.g., Mosquitto with SSL/TLS, AWS IoT, or private EMQX cluster).
>   2. Enable client authentication (username/password or client certificates).
>   3. Use per-device credentials restricted to publishing to that vehicle's topic and a backend account restricted to reading telemetry.

---

## Automated Tests & Build

```bash
npm test                    # Worker and frontend tests (Node.js 22.15+)
npm run build --prefix frontend
```
