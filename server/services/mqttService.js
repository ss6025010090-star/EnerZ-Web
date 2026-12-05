
import mqtt from "mqtt";
import pool from "../config/db.js";

import {
  saveOfflineReading,
} from "./offlineStorageService.js";

import {
  syncPendingReadings,
} from "./syncService.js";

import offlineDb from "../config/offlineDb.js";

const MQTT_URL = "mqtt://localhost:1883";

const floorEnergyData = {
  simulation: {
    1: { firstEnergy: null, energyToday: 0, readingDate: null },
    2: { firstEnergy: null, energyToday: 0, readingDate: null },
  },
  hardware: {
    1: { firstEnergy: null, energyToday: 0, readingDate: null },
    2: { firstEnergy: null, energyToday: 0, readingDate: null },
  },
};
// Restore today's energy baseline from Supabase.

const getCambodiaDate = (date) => {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
};

const restoreFloorEnergyData = async () => {
  const today = getCambodiaDate(new Date());

  // Read today's local SQLite readings.
  const localRows = offlineDb.prepare(`
    SELECT floor_number, data_source, meter_energy, received_at
    FROM pending_readings
    WHERE meter_energy IS NOT NULL
    ORDER BY received_at ASC, id ASC
  `).all();

  const readingsBySource = {
    simulation: { 1: [], 2: [] },
    hardware: { 1: [], 2: [] },
  };

  // Keep only readings from today in Cambodia.
  for (const row of localRows) {
    const source = row.data_source || "simulation";
  
    if (
      getCambodiaDate(new Date(row.received_at)) === today &&
      readingsBySource[source]?.[row.floor_number]
    ) {
      readingsBySource[source][row.floor_number].push({
        energy: Number(row.meter_energy),
        time: new Date(row.received_at).getTime(),
      });
    }
  }

  // Also retrieve today's cloud readings.
  try {
    const result = await pool.query(`
      SELECT floor_number, data_source, meter_energy, recorded_at
      FROM floor_live_readings
      WHERE meter_energy IS NOT NULL
        AND (recorded_at AT TIME ZONE 'Asia/Phnom_Penh')::date =
            (NOW() AT TIME ZONE 'Asia/Phnom_Penh')::date
      ORDER BY recorded_at ASC, id ASC
    `);

    for (const row of result.rows) {
      const source = row.data_source || "simulation";
    
      if (!readingsBySource[source]?.[row.floor_number]) continue;
    
      readingsBySource[source][row.floor_number].push({
        energy: Number(row.meter_energy),
        time: new Date(row.recorded_at).getTime(),
      });
    }

    console.log("Cloud energy readings loaded.");
  } catch (error) {
    console.warn(
      "Supabase unavailable. Restoring energy baseline from SQLite.",
      error.message
    );
  }

  // Calculate the starting energy for each floor.
  // Calculate the starting energy for each source and floor.
for (const source of ["simulation", "hardware"]) {
  for (const floorNumber of [1, 2]) {
    const readings = readingsBySource[source][floorNumber];

    if (readings.length === 0) {
      console.log(
        `${source} - Floor ${floorNumber}: No readings available for today.`
      );
      continue;
    }

    readings.sort((a, b) => a.time - b.time);

    const firstEnergy = readings[0].energy;
    const latestEnergy = readings[readings.length - 1].energy;

    const meterWasReset = latestEnergy < firstEnergy;

    floorEnergyData[source][floorNumber].firstEnergy = meterWasReset
      ? latestEnergy
      : firstEnergy;

    floorEnergyData[source][floorNumber].energyToday = 0;
    floorEnergyData[source][floorNumber].readingDate = today;

    console.log(
      `${source} - Floor ${floorNumber}: Starting energy = ${floorEnergyData[source][floorNumber].firstEnergy}`,
      meterWasReset ? "(reset detected)" : "(normal)"
    );
  }
}

  console.log("Today's energy baseline restored.");
};


export const startMqttService = () => {
  const client = mqtt.connect(MQTT_URL, {
    username: process.env.MQTT_USERNAME,
    password: process.env.MQTT_PASSWORD,
  });

  // Restore energy baseline when the service starts.
  const baselineReady = restoreFloorEnergyData().catch((error) => {
    console.error("Error restoring energy data:", error.message);
  });

  // Retry pending uploads every 10 seconds.
  const syncTimer = setInterval(() => {
    syncPendingReadings();
  }, 10000);

  // Also try to upload pending readings immediately.
  syncPendingReadings();

  client.on("connect", () => {
    console.log("Connected to MQTT Broker!");

    client.subscribe("enersight/#", (error) => {
      if (error) {
        console.error("MQTT subscription error:", error);
      } else {
        console.log("Subscribed to EnerSight topics!");
      }
    });
  });

  client.on("message", async (topic, message) => {
    try {

      await baselineReady;

      const data = JSON.parse(message.toString());

      console.log("Topic:", topic);
      console.log("Received data:", data);

      // Validate incoming MQTT data.
      if (
        ![1, 2].includes(data.floorNumber) ||
        !Number.isFinite(data.voltage) ||
        !Number.isFinite(data.current) ||
        !Number.isFinite(data.power) ||
        !Number.isFinite(data.energy) ||
        data.voltage < 0 ||
        data.current < 0 ||
        data.power < 0 ||
        data.energy < 0
      ) {
        console.error("Invalid MQTT data:", data);
        return;
      }

      // Validate light data if provided.
      if (
        data.lights !== undefined &&
        (
          !Array.isArray(data.lights) ||
          data.lights.some((light) =>
            !light ||
            typeof light.deviceCode !== "string" ||
            !["ON", "OFF"].includes(light.status) ||
            !Number.isFinite(light.power) ||
            light.power < 0
          )
        )
      ) {
        console.error("Invalid MQTT light data:", data);
        return;
      }

            // Reject physically impossible PZEM hardware readings.
            if (data.dataSource === "hardware") {
              const apparentPower = data.voltage * data.current;
            
              const isLightOff =
                data.voltage === 0 &&
                data.current === 0 &&
                data.power === 0;
            
              const isValidLightOn =
                data.voltage >= 80 &&
                data.voltage <= 260 &&
                data.current <= 100 &&
                data.power <= apparentPower * 1.1 + 5;
            
              if (!isLightOff && !isValidLightOn) {
                console.error("Invalid hardware measurement rejected:", data);
                return;
              }
            }

      const totalPower = data.power / 1000;

      const source =
        data.dataSource === "hardware" ? "hardware" : "simulation";

      const floorData = floorEnergyData[source][data.floorNumber];

      const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Phnom_Penh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());

      // Calculate today's energy consumption.
      if (floorData.readingDate !== today) {
        floorData.firstEnergy = data.energy;
        floorData.energyToday = 0;
        floorData.readingDate = today;
      } else {
        floorData.energyToday = Number(
          (data.energy - floorData.firstEnergy).toFixed(4)
        );
      }

      // STEP 1: Save the reading locally first.
      const savedReading = saveOfflineReading({
        floorNumber: data.floorNumber,
        dataSource: source,
        voltage: data.voltage,
        current: data.current,
        totalPower,
        energyToday: floorData.energyToday,
        meterEnergy: data.energy,
        lights: data.lights || [],
      });

      console.log(
        `Floor ${data.floorNumber}: Saved locally!`,
        `Event ID: ${savedReading.eventId}`
      );

      // STEP 2: Try uploading pending readings to Supabase.
      await syncPendingReadings();

    } catch (error) {
      console.error(
        "Error processing MQTT message:",
        error.message
      );
    }
  });

  client.on("error", (error) => {
    console.error("MQTT connection error:", error.message);
  });

  return client;
};
