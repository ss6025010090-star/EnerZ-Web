
import mqtt from "mqtt";
import pool from "../config/db.js";
import offlineDb from "../config/offlineDb.js";

const MQTT_URL = "mqtt://localhost:1883";
const PUBLISH_INTERVAL = 5000;

const floorData = {
  1: {
    voltage: 220,
    meterEnergy: 100.001,
  },
  2: {
    voltage: 220,
    meterEnergy: 50.000,
  },
};

// Restore the latest meter readings.
// Prefer whichever source has the newest timestamp.
const restoreMeterEnergy = async () => {
  for (const floorNumber of [1, 2]) {
    let latestEnergy = floorData[floorNumber].meterEnergy;
    let latestTime = null;

    // First, check the latest local SQLite reading.
    const localReading = offlineDb.prepare(`
      SELECT meter_energy, received_at
      FROM pending_readings
      WHERE floor_number = ?
        AND data_source = 'simulation'
      ORDER BY received_at DESC, id DESC
      LIMIT 1
    `).get(floorNumber);

    if (localReading) {
      latestEnergy = Number(localReading.meter_energy);
      latestTime = new Date(localReading.received_at).getTime();
    }

    // Then, try to check the latest Supabase reading.
    try {
      const result = await pool.query(
        `SELECT meter_energy, recorded_at
        FROM floor_live_readings
        WHERE floor_number = $1
          AND data_source = 'simulation'
          AND meter_energy IS NOT NULL
        ORDER BY recorded_at DESC
        LIMIT 1`,
        [floorNumber]
      );

      if (result.rows.length > 0) {
        const cloudReading = result.rows[0];
        const cloudTime = new Date(cloudReading.recorded_at).getTime();

        if (
          !latestTime ||
          (Number.isFinite(cloudTime) && cloudTime > latestTime)
        ) {
          latestEnergy = Number(cloudReading.meter_energy);
        }
      }
    } catch (error) {
      console.warn(
        `Floor ${floorNumber}: Supabase unavailable. Using local/default energy.`,
        error.message
      );
    }

    if (Number.isFinite(latestEnergy)) {
      floorData[floorNumber].meterEnergy = latestEnergy;
    }

    console.log(
      `Floor ${floorNumber}: Publisher starting at ${floorData[floorNumber].meterEnergy.toFixed(4)} kWh`
    );
  }

  console.log("MQTT publisher energy readings restored.");
};

export const startMqttTestPublisher = () => {
  const client = mqtt.connect(MQTT_URL, {
    username: process.env.MQTT_USERNAME,
    password: process.env.MQTT_PASSWORD,
  });

  let publishTimer = null;
  let initialized = false;

  const generateReading = (floorNumber) => {
    const floor = floorData[floorNumber];

    const deviceCodes =
      floorNumber === 1
        ? ["LT-1", "LT-2"]
        : ["LT-3"];

    const lights = deviceCodes.map((deviceCode) => {
      const status = Math.random() > 0.5 ? "ON" : "OFF";

      const power =
        status === "ON"
          ? Number((0.0425 + Math.random() * 0.005).toFixed(4))
          : 0;

      return {
        deviceCode,
        status,
        power,
      };
    });

    const totalLightPower = lights.reduce(
      (sum, light) => sum + light.power,
      0
    );

    const power = Number((totalLightPower * 1000).toFixed(2));
    const current = Number((power / floor.voltage).toFixed(3));

    const energyIncrease =
      (power / 1000) * (PUBLISH_INTERVAL / 3600000);

    floor.meterEnergy += energyIncrease;

    return {
      floorNumber,
      voltage: floor.voltage,
      current,
      power,
      energy: Number(floor.meterEnergy.toFixed(4)),
      lights,
    };
  };

  

  const publishFloorReadings = () => {
    for (const floorNumber of [1, 2]) {
      const reading = {
        ...generateReading(floorNumber),
        dataSource: "simulation",
      };
  
      const topic = `enersight/floor${floorNumber}`;
  
      client.publish(topic, JSON.stringify(reading), (error) => {
        if (error) {
          console.error(
            `Floor ${floorNumber}: Publishing failed`,
            error
          );
        } else {
          console.log(
            `Floor ${floorNumber}: Fake reading published`,
            reading
          );
        }
      });
    }
  };
  


  client.on("connect", async () => {
    console.log("MQTT Test Publisher connected!");

    if (!initialized) {
      try {
        await restoreMeterEnergy();
        initialized = true;
      } catch (error) {
        console.error(
          "Could not restore publisher energy readings:",
          error.message
        );

        // Keep the default values and allow publishing to continue.
        initialized = true;
      }
    }

    if (publishTimer) {
      clearInterval(publishTimer);
    }

    publishFloorReadings();

    publishTimer = setInterval(
      publishFloorReadings,
      PUBLISH_INTERVAL
    );
  });

  client.on("error", (error) => {
    console.error(
      "MQTT Test Publisher error:",
      error.message
    );
  });

  return client;
};
