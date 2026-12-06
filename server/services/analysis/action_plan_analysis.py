
import argparse
import json

from .database import (
    get_recent_floor_readings,
    get_latest_floor_data_source
)
from .energy_analysis import analyze_daily_energy
from .recommendation_engine import generate_all_recommendations


def analyze_action_plans(data_source=None):
    """
    Analyze each floor using its latest active data source.
    """

    readings_by_floor = {}
    daily_results_by_floor = {}
    floor_sources = {}

    for floor_number in [1, 2]:

        floor_key = f"floor_{floor_number}"

        # Use an explicitly supplied source if provided.
        # Otherwise, detect the latest source from the database.
        source = (
            data_source
            if data_source is not None
            else get_latest_floor_data_source(floor_number)
        )

        floor_sources[floor_key] = source

        print(
            f"{floor_key}: Using {source} data",
            file=__import__("sys").stderr
        )

        readings = get_recent_floor_readings(
            floor_number,
            days=30,
            data_source=source
        )

        readings_by_floor[floor_key] = readings

        daily_results_by_floor[floor_key] = analyze_daily_energy(
            floor_number,
            source,
            readings
        )

    recommendations = generate_all_recommendations(
        readings_by_floor=readings_by_floor,
        daily_results_by_floor=daily_results_by_floor,
        floor_sources=floor_sources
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
        default=None
    )

    args = parser.parse_args()

    results = analyze_action_plans(args.source)

    print(json.dumps(results))
