
import { supabase } from "../config/supabaseClient";

// Get the latest reading for a floor
export const getLatestFloorReading = async (floorNumber) => {
  const { data: floor, error } = await supabase
    .from("floor_live_readings")
    .select("id, floor_number, total_power, energy_today, recorded_at")
    .eq("floor_number", floorNumber)
    .order("recorded_at", { ascending: false })
    .limit(1)
    .single();

  if (error) throw error;

  const { data: lights, error: lightError } = await supabase
    .from("light_readings")
    .select("device_code, status, power")
    .eq("reading_id", floor.id);

  if (lightError) throw lightError;

  return {
    floorNumber: floor.floor_number,
    totalPower: Number(floor.total_power),
    energyToday: Number(floor.energy_today),
    recordedAt: floor.recorded_at,
    lights: lights.map((light) => ({
      deviceCode: light.device_code,
      status: light.status,
      power: Number(light.power),
    })),
  };
};

// Get all readings for today

export const getTodayFloorReadings = async (
  floorNumber,
  lastRecordedAt = null
) => {
  // Get today's date in Cambodia
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date());

  const year = Number(parts.find((p) => p.type === "year").value);
  const month = Number(parts.find((p) => p.type === "month").value);
  const day = Number(parts.find((p) => p.type === "day").value);

  // Cambodia is UTC+7
  const startUTC = new Date(
    Date.UTC(year, month - 1, day) - 7 * 60 * 60 * 1000
  ).toISOString();

  const endUTC = new Date(
    Date.UTC(year, month - 1, day + 1) - 7 * 60 * 60 * 1000
  ).toISOString();

  // Store all readings here
  let allReadings = [];
  let from = 0;
  const batchSize = 1000;

  // Fetch readings in batches
  while (true) {
    let query = supabase
  .from("floor_live_readings")
  .select("id, floor_number, total_power, energy_today, recorded_at")
  .eq("floor_number", floorNumber)
  .gte("recorded_at", startUTC)
  .lt("recorded_at", endUTC);

  if (lastRecordedAt) {
    query = query.gt("recorded_at", lastRecordedAt);
  }

  const { data, error } = await query
    .order("recorded_at", { ascending: true })
    .range(from, from + batchSize - 1);

    if (error) throw error;

    allReadings = [...allReadings, ...data];

    if (data.length < batchSize) break;

    from += batchSize;
  }

  return allReadings.map((reading) => ({
    id: reading.id,
    floorNumber: reading.floor_number,
    totalPower: Number(reading.total_power),
    energyToday: Number(reading.energy_today),
    recordedAt: reading.recorded_at,
  }));
};

