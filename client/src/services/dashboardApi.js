
import axios from "axios";
import { supabase } from "../config/supabaseClient";

// Keep Express API for the functions we haven't migrated yet
const API = axios.create({
  baseURL: "http://localhost:3001/api/dashboard",
});

// KPI (now using Supabase directly)
export const getKPI = async (month) => {
  // Get selected month's data
  const { data, error } = await supabase
    .from("electricity_usage_data")
    .select(`
      Month,
      Period_Start,
      Total_kWh,
      Expense,
      No_of_Days,
      Status,
      Period_End
    `)
    .eq("Month", month)
    .single();

  if (error) {
    console.error("KPI error:", error);
    throw error;
  }

  // Get previous month's consumption
  const { data: previousData, error: previousError } = await supabase
    .from("electricity_usage_data")
    .select("Total_kWh")
    .lt("Period_End", data.Period_Start)
    .order("Period_End", { ascending: false })
    .limit(1);

  if (previousError) {
    console.error("Previous month KPI error:", previousError);
    throw previousError;
  }

  let changePercent = 0;

  if (previousData.length > 0) {
    const previous = Number(previousData[0].Total_kWh);
    const current = Number(data.Total_kWh);

    if (previous !== 0) {
      changePercent = ((current - previous) / previous) * 100;
    }
  }

  return {
    month: data.Month,
    total_kwh: data.Total_kWh,
    expense: data.Expense,
    no_of_days: data.No_of_Days,
    average_daily_usage:
      Number(data.Total_kWh) / Number(data.No_of_Days),
    status: data.Status,
    change_percent: changePercent.toFixed(2),
  };
};

// Monthly Usage Table (now using Supabase directly)
export const getMonthlyUsage = async () => {
  const { data, error } = await supabase
    .from("electricity_usage_data")
    .select(`
      Month,
      Period_Start,
      Period_End,
      No_of_Days,
      Previous_kWh,
      Current_kWh,
      Total_kWh,
      Rate_per_kWh,
      Expense,
      Status
    `)
    .order("Period_Start", { ascending: true });

  if (error) {
    console.error("Monthly usage error:", error);
    throw error;
  }

  return data.map((row) => ({
    month: row.Month,
    period_start: row.Period_Start,
    period_end: row.Period_End,
    no_of_days: row.No_of_Days,
    previous_kwh: row.Previous_kWh,
    current_kwh: row.Current_kWh,
    total_kwh: row.Total_kWh,
    rate_per_kwh: row.Rate_per_kWh,
    expense: row.Expense,
    status: row.Status,
  }));
};

// Trend Chart (now using Supabase directly)

export const getTrends = async (year) => {
  const selectedYear = parseInt(year, 10);

  if (!Number.isInteger(selectedYear)) {
    throw new Error("A valid year is required.");
  }

  let startDate;
  let endDate;

  // Special date range for 2026
  if (selectedYear === 2026) {
    startDate = "2025-12-01";
    endDate = "2026-12-01";
  } else {
    // Normal calendar year for other years
    startDate = `${selectedYear}-01-01`;
    endDate = `${selectedYear + 1}-01-01`;
  }

  const { data, error } = await supabase
    .from("electricity_usage_data")
    .select(`
      Month,
      Period_Start,
      Period_End,
      Total_kWh,
      Expense,
      Status
    `)
    .gte("Period_Start", startDate)
    .lt("Period_Start", endDate)
    .order("Period_Start", { ascending: true });

  if (error) {
    console.error("Trend chart error:", error);
    throw error;
  }

  return data.map((row) => ({
    month: row.Month,
    period_start: row.Period_Start,
    period_end: row.Period_End,
    total_kwh: row.Total_kWh,
    expense: row.Expense,
    status: row.Status,
  }));
};


// Floor Comparison (now using Supabase directly)
export const getFloorComparison = async (month) => {
  const { data, error } = await supabase
    .from("floor_usage_data")
    .select(`
      Month,
      First_Floor,
      Second_Floor,
      Total_kWh
    `)
    .eq("Month", month)
    .single();

  if (error) {
    console.error("Floor comparison error:", error);
    throw error;
  }

  return {
    month: data.Month,
    first_floor: data.First_Floor,
    second_floor: data.Second_Floor,
    total_kwh: data.Total_kWh,
  };
};

export default API;
