
import { randomUUID } from "crypto";
import offlineDb from "../config/offlineDb.js";

// Save one floor reading and its lights together in SQLite.
export const saveOfflineReading = (data) => {
  const eventId = randomUUID();

  const saveTransaction = offlineDb.transaction(() => {
    const result = offlineDb.prepare(`
        INSERT INTO pending_readings (
          event_id,
          floor_number,
          data_source,
          voltage,
          current,
          total_power,
          energy_today,
          meter_energy,
          received_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        eventId,
        data.floorNumber,
        data.dataSource === "hardware" ? "hardware" : "simulation",
        data.voltage,
        data.current,
        data.totalPower,
        data.energyToday,
        data.meterEnergy,
        new Date().toISOString()
      );

    const readingId = result.lastInsertRowid;

    if (Array.isArray(data.lights)) {
      const insertLight = offlineDb.prepare(`
        INSERT INTO pending_light_readings (
          reading_id,
          device_code,
          status,
          power
        )
        VALUES (?, ?, ?, ?)
      `);

      for (const light of data.lights) {
        insertLight.run(
          readingId,
          light.deviceCode,
          light.status,
          light.status === "ON" ? light.power : 0
        );
      }
    }

    return {
      localId: readingId,
      eventId,
    };
  });

  return saveTransaction();
};

// Get pending readings in the order they were received.
export const getPendingReadings = () => {
  return offlineDb.prepare(`
    SELECT *
    FROM pending_readings
    WHERE synced = 0
    ORDER BY id ASC
  `).all();
};

// Get lights belonging to one local floor reading.
export const getPendingLights = (readingId) => {
  return offlineDb.prepare(`
    SELECT device_code, status, power
    FROM pending_light_readings
    WHERE reading_id = ?
    ORDER BY id ASC
  `).all(readingId);
};

// Mark a reading as synchronized after Supabase confirms its upload.
export const markReadingAsSynced = (readingId) => {
  return offlineDb.prepare(`
    UPDATE pending_readings
    SET synced = 1
    WHERE id = ?
  `).run(readingId);
};

console.log("Offline storage service is ready!");
