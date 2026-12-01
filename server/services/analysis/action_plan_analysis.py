
import argparse
import json

from .database import get_recent_floor_readings
from .energy_analysis import analyze_daily_energy
from .recommendation_engine import generate_all_recommendations


def analyze_action_plans(data_source="simulation"):
    """
    Generate daily analysis and recommendations using
    the same database readings for each floor.
    """

    readings_by_floor = {}
    daily_results_by_floor = {}

    # Retrieve readings and calculate daily analysis once per floor.
    for floor_number in [1, 2]:

        floor_key = f"floor_{floor_number}"

        readings = get_recent_floor_readings(
            floor_number,
            days=30,
            data_source=data_source
        )

        readings_by_floor[floor_key] = readings

        daily_results_by_floor[floor_key] = analyze_daily_energy(
            floor_number,
            data_source,
            readings
        )

    # Reuse the readings and daily analysis results.
    recommendations = generate_all_recommendations(
        data_source,
        readings_by_floor,
        daily_results_by_floor
    )

    return {
        "recommendations": recommendations,
        "daily_analysis": daily_results_by_floor
    }


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--source",
        choices=["simulation", "hardware"],
        default="simulation"
    )

    args = parser.parse_args()

    results = analyze_action_plans(args.source)

    print(json.dumps(results))
