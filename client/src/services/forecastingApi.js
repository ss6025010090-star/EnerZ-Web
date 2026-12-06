
import { supabase } from "../config/supabaseClient";

export const getForecastingData = async () => {
  try {
    // 1. Get historical monthly records
    const { data: usageData, error: usageError } = await supabase
      .from("electricity_usage_data")
      .select("Month, Period_Start, Status")
      .eq("Status", "Actual")
      .order("Period_Start", { ascending: true });

    if (usageError) throw usageError;

    // 2. Get monthly floor usage
    const { data: floorData, error: floorError } = await supabase
      .from("floor_usage_data")
      .select("Month, Total_kWh");

    if (floorError) throw floorError;

    // 3. Get the latest saved forecast
    const { data: forecastData, error: forecastError } = await supabase
      .from("electricity_forecasts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (forecastError) throw forecastError;

    // 4. Match historical usage with floor usage
    const forecastYear = String(
      forecastData.forecast_month
    ).slice(0, 4);
    const floorUsageMap = new Map(
      floorData.map((item) => [
        item.Month,
        Number(item.Total_kWh)
      ])
    );

    const actualRecords = usageData
    .filter(
      (item) =>
        String(item.Period_Start).startsWith(forecastYear) &&
        floorUsageMap.has(item.Month)
    )
      .map((item) => ({
        Month: item.Month,
        Period_Start: item.Period_Start,
        Actual_Usage: floorUsageMap.get(item.Month),
        Predicted_Usage: null
      }));

    if (actualRecords.length === 0) {
      throw new Error("No historical actual usage data found.");
    }

    // 5. Prepare the prediction
    const forecastMonth = new Date(
      `${forecastData.forecast_month}T00:00:00Z`
    );

    const forecastLabel = forecastMonth.toLocaleDateString(
      "en-US",
      { month: "short", year: "2-digit", timeZone: "UTC" }
    ).replace(" ", "-");

    const prediction = {
      Month: forecastLabel,
      Period_Start: forecastData.forecast_month,
      First_Floor_Predicted: Number(
        forecastData.first_floor_predicted
      ),
      Second_Floor_Predicted: Number(
        forecastData.second_floor_predicted
      ),
      Total_Predicted: Number(
        forecastData.total_predicted
      ),
      Predicted_Cost: Number(
        forecastData.predicted_cost
      ),
      Usage_Change_Percent: Number(
        forecastData.usage_change_percent
      )
    };

    // Start the predicted line from the latest actual month
    const latestActual = actualRecords[actualRecords.length - 1];
    latestActual.Predicted_Usage = latestActual.Actual_Usage;

    // Add the forecast month to the chart
    const chart = [
      ...actualRecords,
      {
        Month: prediction.Month,
        Period_Start: prediction.Period_Start,
        Actual_Usage: null,
        Predicted_Usage: prediction.Total_Predicted
      }
    ];

    return {
      chart,
      forecast: [prediction]
    };

  } catch (error) {
    console.error("Failed to fetch forecasting data:", error);
    throw error;
  }
};
