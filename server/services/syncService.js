
import pool from "../config/db.js";

import {
  getPendingReadings,
  getPendingLights,
  markReadingAsSynced,
} from "./offlineStorageService.js";

let isSyncing = false;

export const syncPendingReadings = async () => {
  // Prevent multiple synchronization processes running together.
  if (isSyncing) {
    return;
  }

  isSyncing = true;

  try {
    const pendingReadings = getPendingReadings();

    if (pendingReadings.length === 0) {
      return;
    }

    console.log(
      `Starting synchronization: ${pendingReadings.length} pending readings`
    );

    for (const reading of pendingReadings) {
        let dbClient;
        let transactionStarted = false;
        let dbClientHasError = false;
        let dbClientErrorHandler;

      try {
        dbClient = await pool.connect();

        dbClientErrorHandler = (error) => {
            dbClientHasError = true;
            console.error("PostgreSQL client error:", error.message);
        };
          
        dbClient.on("error", dbClientErrorHandler);

        await dbClient.query("BEGIN");
        transactionStarted = true;

        // Insert the floor reading using its unique event ID.
        const result = await dbClient.query(
          `INSERT INTO floor_live_readings (
            floor_number,
            data_source,
            voltage,
            current,
            total_power,
            energy_today,
            meter_energy,
            recorded_at,
            source_event_id
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (source_event_id)
          WHERE source_event_id IS NOT NULL
          DO NOTHING
          RETURNING id`,
          [
            reading.floor_number,
            reading.data_source,
            reading.voltage,
            reading.current,
            reading.total_power,
            reading.energy_today,
            reading.meter_energy,
            reading.received_at,
            reading.event_id,
          ]
        );

        let cloudReadingId;

        if (result.rows.length > 0) {
          // New floor reading was inserted.
          cloudReadingId = result.rows[0].id;

          // Insert its associated light readings.
          const lights = getPendingLights(reading.id);

          for (const light of lights) {
            await dbClient.query(
              `INSERT INTO light_readings (
                reading_id,
                device_code,
                status,
                power
              )
              VALUES ($1, $2, $3, $4)`,
              [
                cloudReadingId,
                light.device_code,
                light.status,
                light.power,
              ]
            );
          }
        } else {
          // This event was uploaded before.
          // Find its existing cloud reading instead of duplicating it.
          const existingReading = await dbClient.query(
            `SELECT id
             FROM floor_live_readings
             WHERE source_event_id = $1`,
            [reading.event_id]
          );

          if (existingReading.rows.length === 0) {
            throw new Error(
              `Could not find uploaded event: ${reading.event_id}`
            );
          }

          cloudReadingId = existingReading.rows[0].id;
        }

        // Commit floor and light readings together.
        await dbClient.query("COMMIT");
        transactionStarted = false;

        // Mark local reading as synchronized only after cloud commit.
        // Mark local reading as synchronized only after cloud commit.
        try {
            const syncResult = markReadingAsSynced(reading.id);
          
            if (syncResult.changes !== 1) {
              throw new Error(
                `Could not update local sync status for reading ${reading.id}`
              );
            }
          
          } catch (error) {
            console.error(
              `Cloud upload succeeded, but local sync status update failed for event ${reading.event_id}:`,
              error.message
            );
          
            // Keep the reading pending so it can be safely retried.
            break;
          }
        
        console.log(
            `Floor ${reading.floor_number}: Reading synchronized successfully!`
        );

      } catch (error) {
        if (dbClient && transactionStarted) {
          try {
            await dbClient.query("ROLLBACK");
          } catch (rollbackError) {
            console.error(
              "Synchronization rollback failed:",
              rollbackError.message
            );
          }
        }

        console.error(
          `Synchronization failed for event ${reading.event_id}:`,
          error.message
        );

        // Stop here and retry later when the connection is available.
        break;

      } finally {
        if (dbClient) {
            if (dbClientErrorHandler) {
              dbClient.removeListener("error", dbClientErrorHandler);
            }
        
            dbClient.release(dbClientHasError);
          }
      }
    }

  } catch (error) {
    console.error("Error checking pending readings:", error.message);

  } finally {
    isSyncing = false;
  }
};

console.log("Synchronization service is ready!");
