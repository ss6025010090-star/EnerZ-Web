import argparse
import json
from collections import defaultdict
from datetime import datetime
from statistics import median
from zoneinfo import ZoneInfo
from pprint import pprint

from .database import get_recent_floor_readings


TIMEZONE = ZoneInfo("Asia/Phnom_Penh")

# Based on the historical data currently available.
MIN_DAILY_READINGS = 3000

# A daily usage value above this multiple of the historical median
# will be flagged as abnormal.
ANOMALY_MULTIPLIER = 5

# Additional allowance above the historical median, in kWh.
ANOMALY_MINIMUM_INCREASE = 1.0
# Minimum decrease required to identify a counter reset (kWh).
COUNTER_RESET_THRESHOLD_KWH = 0.05


def convert_to_float(value):
    """Convert PostgreSQL numeric values into Python floats."""

    if value is None:
        return None

    return float(value)


def get_local_date(timestamp):
    """Convert a timestamp into the Cambodia local date."""

    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=TIMEZONE)

    return timestamp.astimezone(TIMEZONE).date()




def is_complete_day(day):
    """
    Check whether readings cover nearly the entire
    Cambodia local day.
    """

    first_value = day["first_reading"]
    last_value = day["last_reading"]

    first_reading = (
        first_value
        if isinstance(first_value, datetime)
        else datetime.fromisoformat(first_value)
    )

    last_reading = (
        last_value
        if isinstance(last_value, datetime)
        else datetime.fromisoformat(last_value)
    )

    if first_reading.tzinfo is None:
        first_reading = first_reading.replace(tzinfo=TIMEZONE)

    if last_reading.tzinfo is None:
        last_reading = last_reading.replace(tzinfo=TIMEZONE)

    first_reading = first_reading.astimezone(TIMEZONE)
    last_reading = last_reading.astimezone(TIMEZONE)

    start_limit = first_reading.replace(
        hour=0,
        minute=30,
        second=0,
        microsecond=0
    )

    end_limit = last_reading.replace(
        hour=23,
        minute=30,
        second=0,
        microsecond=0
    )

    return (
        first_reading <= start_limit
        and last_reading >= end_limit
    )




def calculate_positive_energy_usage(records, field):
    """
    Calculate energy usage from consecutive counter readings.

    Positive differences represent energy consumption.
    Negative differences indicate a counter reset and are ignored.
    """

    total_usage = 0.0
    reset_count = 0
    previous_value = None

    for record in records:

        current_value = convert_to_float(record[field])

        if current_value is None:
            continue

        if previous_value is not None:

            difference = current_value - previous_value

            if difference < -COUNTER_RESET_THRESHOLD_KWH:
                # A significant decrease indicates a counter reset.
                reset_count += 1

            elif difference > 0:
                # Count positive energy increases.
                total_usage += difference

            # Small negative differences are ignored.

        previous_value = current_value

    return round(total_usage, 4), reset_count



def collect_daily_readings(
    floor_number,
    data_source="simulation",
    readings=None
):
    """
    Retrieve pre-calculated daily summaries from PostgreSQL.
    """

    if readings is None:
        readings = get_recent_floor_readings(
            floor_number,
            days=30,
            data_source=data_source
        )

    daily_results = []

    for reading in readings:

        usage_date = reading["usage_date"]

        if hasattr(usage_date, "isoformat"):
            usage_date = usage_date.isoformat()
        else:
            usage_date = str(usage_date)

        first_reading = reading["first_reading"]
        last_reading = reading["last_reading"]

        daily_energy = convert_to_float(
            reading["daily_energy_kwh"]
        )

        reset_count = int(
            reading["counter_reset_count"] or 0
        )

        daily_results.append({
            "floor_number": floor_number,
            "usage_date": usage_date,
            "reading_count": int(reading["reading_count"]),

            "first_reading": first_reading.isoformat(),
            "last_reading": last_reading.isoformat(),

            "lowest_energy": convert_to_float(
                reading["lowest_energy"]
            ),

            "highest_energy": convert_to_float(
                reading["highest_energy"]
            ),

            "daily_energy_kwh": (
                daily_energy if daily_energy is not None else 0.0
            ),

            "meter_energy_difference": convert_to_float(
                reading["meter_energy_difference"]
            ),

            "energy_source": reading["energy_source"],

            "counter_reset_count": reset_count,
            "counter_reset_detected": reset_count > 0
        })

    return sorted(
        daily_results,
        key=lambda item: item["usage_date"]
    )



def analyze_daily_energy(
    floor_number,
    data_source="simulation",
    readings=None
):
    """
    Analyze daily energy consumption and identify abnormal days.
    """

    daily_results = collect_daily_readings(
        floor_number,
        data_source,
        readings
    )

    if not daily_results:
        return []

    today = datetime.now(TIMEZONE).date().isoformat()

    # Only use complete historical days without detected counter resets.
    historical_values = [
        day["daily_energy_kwh"]
        for day in daily_results
        if (
            day["usage_date"] != today
            and day["reading_count"] >= MIN_DAILY_READINGS
            and is_complete_day(day)
            and not day["counter_reset_detected"]
        )
    ]

    if historical_values:

        historical_median = median(historical_values)

        anomaly_threshold = max(
            historical_median * ANOMALY_MULTIPLIER,
            historical_median + ANOMALY_MINIMUM_INCREASE
        )

    else:

        historical_median = None
        anomaly_threshold = None

    for day in daily_results:

        usage = day["daily_energy_kwh"]

        if day["counter_reset_detected"]:

            status = "data_quality_issue"

        elif day["usage_date"] == today:

            status = "partial"

        elif (
            anomaly_threshold is not None
            and usage > anomaly_threshold
        ):

            status = "anomaly"

        elif day["reading_count"] < MIN_DAILY_READINGS:

            status = "insufficient_data"

        elif not is_complete_day(day):

            status = "partial"

        else:

            status = "normal"

        day["historical_median_kwh"] = (
            round(historical_median, 4)
            if historical_median is not None
            else None
        )

        day["anomaly_threshold_kwh"] = (
            round(anomaly_threshold, 4)
            if anomaly_threshold is not None
            else None
        )

        day["status"] = status

        day["usable_for_baseline"] = (
            status == "normal"
            and not day["counter_reset_detected"]
        )

    return daily_results


def analyze_all_floors(data_source="simulation"):
    """Analyze energy consumption for Floor 1 and Floor 2."""

    results = {}

    for floor_number in [1, 2]:

        results[f"floor_{floor_number}"] = analyze_daily_energy(
            floor_number,
            data_source
        )

    return results



if __name__ == "__main__":

    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--source",
        choices=["simulation", "hardware"],
        default="simulation"
    )

    args = parser.parse_args()

    analysis_results = analyze_all_floors(args.source)

    print(json.dumps(analysis_results))

