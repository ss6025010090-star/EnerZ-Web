
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Store the database inside server/data/
const dbPath = path.join(__dirname, "../data/offline_readings.db");

const offlineDb = new Database(dbPath);

// Enable foreign key relationships
offlineDb.pragma("foreign_keys = ON");

// Create tables for offline readings
offlineDb.exec(`
  CREATE TABLE IF NOT EXISTS pending_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    floor_number INTEGER NOT NULL,
    voltage REAL NOT NULL,
    current REAL NOT NULL,
    total_power REAL NOT NULL,
    energy_today REAL NOT NULL,
    meter_energy REAL NOT NULL,
    received_at TEXT NOT NULL,
    synced INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS pending_light_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reading_id INTEGER NOT NULL,
    device_code TEXT NOT NULL,
    status TEXT NOT NULL,
    power REAL NOT NULL,
    FOREIGN KEY (reading_id)
      REFERENCES pending_readings(id)
      ON DELETE CASCADE
  );

    CREATE INDEX IF NOT EXISTS idx_pending_readings_synced
    ON pending_readings (synced, id);
`);

console.log("Local SQLite database is ready!");

export default offlineDb;
