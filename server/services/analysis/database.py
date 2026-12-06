
import os

from dotenv import load_dotenv
from sqlalchemy import text, create_engine
from services.forecasting.database import SERVER_DIR

load_dotenv(SERVER_DIR / ".env")

SUPABASE_DATABASE_URL = os.getenv("DATABASE_URL")


_analysis_engine = None


def get_analysis_database_engine():
    global _analysis_engine

    if not SUPABASE_DATABASE_URL:
        raise ValueError("DATABASE_URL is missing from server/.env")

    if _analysis_engine is None:
        from sqlalchemy.engine import make_url

        database_url = make_url(SUPABASE_DATABASE_URL).set(
            drivername="postgresql+psycopg2"
        )

        _analysis_engine = create_engine(
            database_url,
            pool_size=5,
            max_overflow=2,
            pool_pre_ping=True
        )

    return _analysis_engine




def get_latest_floor_data_source(floor_number):
    """
    Get the source of the latest reading received within 30 seconds.
    Fall back to simulation if no recent reading exists.
    """

    engine = get_analysis_database_engine()

    query = text("""
        SELECT COALESCE(data_source, 'simulation') AS data_source
        FROM floor_live_readings
        WHERE floor_number = :floor_number
          AND recorded_at >= NOW() - INTERVAL '30 seconds'
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1
    """)

    with engine.connect() as connection:
        result = connection.execute(
            query,
            {"floor_number": floor_number}
        ).scalar_one_or_none()

    if result not in ("simulation", "hardware"):
        return "simulation"

    return result




def get_recent_floor_readings(floor_number, days=30, data_source="simulation"):
    """
    Retrieve daily energy summaries using PostgreSQL.

    Calculate consecutive energy differences separately
    for each Cambodia local date.
    """

    engine = get_analysis_database_engine()

    query = text("""
        WITH period_readings AS (
            SELECT
                id,
                energy_today,
                recorded_at,
                meter_energy,
                DATE(
                    recorded_at AT TIME ZONE 'Asia/Phnom_Penh'
                ) AS usage_date
            FROM floor_live_readings
            WHERE floor_number = :floor_number
              AND data_source = :data_source
              AND recorded_at >= NOW() - (:days * INTERVAL '1 day')
        ),

        daily_base AS (
            SELECT
                usage_date,
                COUNT(*) AS reading_count,
                MIN(recorded_at) AS first_reading,
                MAX(recorded_at) AS last_reading,
                MIN(energy_today) AS lowest_energy,
                MAX(energy_today) AS highest_energy,
                COUNT(meter_energy) AS meter_reading_count
            FROM period_readings
            GROUP BY usage_date
        ),

        meter_ordered AS (
            SELECT
                usage_date,
                meter_energy,
                LAG(meter_energy) OVER (
                    PARTITION BY usage_date
                    ORDER BY recorded_at, id
                ) AS previous_value
            FROM period_readings
            WHERE meter_energy IS NOT NULL
        ),

        meter_daily AS (
            SELECT
                usage_date,

                SUM(
                    CASE
                        WHEN meter_energy > previous_value
                        THEN meter_energy - previous_value
                        ELSE 0
                    END
                ) AS daily_usage,

                COUNT(*) FILTER (
                    WHERE meter_energy - previous_value < -0.05
                ) AS reset_count,

                MAX(meter_energy) - MIN(meter_energy)
                    AS meter_difference

            FROM meter_ordered
            GROUP BY usage_date
        ),

        energy_ordered AS (
            SELECT
                usage_date,
                energy_today,
                LAG(energy_today) OVER (
                    PARTITION BY usage_date
                    ORDER BY recorded_at, id
                ) AS previous_value
            FROM period_readings
            WHERE energy_today IS NOT NULL
        ),

        energy_daily AS (
            SELECT
                usage_date,

                SUM(
                    CASE
                        WHEN energy_today > previous_value
                        THEN energy_today - previous_value
                        ELSE 0
                    END
                ) AS daily_usage,

                COUNT(*) FILTER (
                    WHERE energy_today - previous_value < -0.05
                ) AS reset_count

            FROM energy_ordered
            GROUP BY usage_date
        )

        SELECT
            base.usage_date,
            base.reading_count,
            base.first_reading,
            base.last_reading,
            base.lowest_energy,
            base.highest_energy,

            CASE
                WHEN base.meter_reading_count > 0
                THEN COALESCE(meter.daily_usage, 0)
                ELSE COALESCE(energy.daily_usage, 0)
            END AS daily_energy_kwh,

            CASE
                WHEN base.meter_reading_count > 0
                THEN meter.meter_difference
                ELSE NULL
            END AS meter_energy_difference,

            CASE
                WHEN base.meter_reading_count > 0
                THEN 'meter_energy'
                ELSE 'energy_today'
            END AS energy_source,

            CASE
                WHEN base.meter_reading_count > 0
                THEN COALESCE(meter.reset_count, 0)
                ELSE COALESCE(energy.reset_count, 0)
            END AS counter_reset_count

        FROM daily_base base

        LEFT JOIN meter_daily meter
            ON meter.usage_date = base.usage_date

        LEFT JOIN energy_daily energy
            ON energy.usage_date = base.usage_date

        ORDER BY base.usage_date ASC
    """)

    with engine.connect() as connection:
        result = connection.execute(
            query,
            {
                "floor_number": floor_number,
                "days": days,
                "data_source": data_source
            }
        )

        return [dict(row._mapping) for row in result]

    

def get_recent_meter_anomalies(floor_number, days=30, data_source="simulation"):
    engine = get_analysis_database_engine()

    query = text("""
        WITH period_readings AS (
            SELECT id, meter_energy, recorded_at
            FROM floor_live_readings
            WHERE floor_number = :floor_number
              AND data_source = :data_source
              AND recorded_at >= NOW() - (:days * INTERVAL '1 day')
        ),
        previous_reading AS (
            SELECT id, meter_energy, recorded_at
            FROM floor_live_readings
            WHERE floor_number = :floor_number
              AND data_source = :data_source
              AND recorded_at < NOW() - (:days * INTERVAL '1 day')
              AND meter_energy IS NOT NULL
            ORDER BY recorded_at DESC, id DESC
            LIMIT 1
        ),
        combined_readings AS (
            SELECT id, meter_energy, recorded_at
            FROM period_readings

            UNION ALL

            SELECT id, meter_energy, recorded_at
            FROM previous_reading
        ),
        non_null_readings AS (
            SELECT id, meter_energy, recorded_at
            FROM combined_readings
            WHERE meter_energy IS NOT NULL
        ),
        ordered_readings AS (
            SELECT
                id,
                meter_energy,
                recorded_at,
                LAG(meter_energy) OVER (
                    ORDER BY recorded_at, id
                ) AS previous_meter_energy
            FROM non_null_readings
        )
        SELECT
            id,
            previous_meter_energy AS previous_reading,
            meter_energy AS current_reading,
            ROUND(
                (meter_energy - previous_meter_energy)::numeric,
                4
            ) AS energy_change_kwh,
            recorded_at
        FROM ordered_readings
        WHERE recorded_at >= NOW() - (:days * INTERVAL '1 day')
          AND previous_meter_energy IS NOT NULL
          AND (
              meter_energy - previous_meter_energy > 1.0
              OR meter_energy - previous_meter_energy < -0.05
          )
        ORDER BY recorded_at ASC
    """)

    with engine.connect() as connection:
        result = connection.execute(
            query,
            {
                "floor_number": floor_number,
                "data_source": data_source,
                "days": days
            }
        )

        return [dict(row._mapping) for row in result]  
    



def get_recent_meter_anomalies(floor_number, days=30, data_source="simulation"):
    """
    Detect sudden meter increases and counter resets
    using PostgreSQL instead of downloading every reading.
    """

    engine = get_analysis_database_engine()

    query = text("""
        WITH period_readings AS (
            SELECT
                id,
                meter_energy,
                recorded_at
            FROM floor_live_readings
            WHERE floor_number = :floor_number
              AND data_source = :data_source
              AND recorded_at >= NOW() - (:days * INTERVAL '1 day')
        ),

        previous_reading AS (
            SELECT
                id,
                meter_energy,
                recorded_at
            FROM floor_live_readings
            WHERE floor_number = :floor_number
              AND data_source = :data_source
              AND recorded_at < NOW() - (:days * INTERVAL '1 day')
            ORDER BY recorded_at DESC
            LIMIT 1
        ),

        combined_readings AS (
            SELECT * FROM period_readings
            UNION ALL
            SELECT * FROM previous_reading
        ),

        ordered_readings AS (
            SELECT
                id,
                meter_energy,
                recorded_at,
                LAG(meter_energy) OVER (
                    ORDER BY recorded_at
                ) AS previous_meter_energy
            FROM combined_readings
        )

        SELECT
            id,
            previous_meter_energy AS previous_reading,
            meter_energy AS current_reading,
            ROUND(
                (meter_energy - previous_meter_energy)::numeric,
                4
            ) AS energy_change_kwh,
            recorded_at
        FROM ordered_readings
        WHERE recorded_at >= NOW() - (:days * INTERVAL '1 day')
          AND previous_meter_energy IS NOT NULL
          AND (
              meter_energy - previous_meter_energy > 1.0
              OR meter_energy - previous_meter_energy < -0.05
          )
        ORDER BY recorded_at ASC
    """)

    with engine.connect() as connection:
        result = connection.execute(
            query,
            {
                "floor_number": floor_number,
                "days": days,
                "data_source": data_source
            }
        )

        return [dict(row._mapping) for row in result]






def get_recent_light_readings(floor_number, limit=1000):
    """
    Retrieve recent lighting readings for a specific floor.
    """

    engine = get_analysis_database_engine()

    query = text("""
        SELECT
            lr.id,
            lr.reading_id,
            fl.floor_number,
            lr.device_code,
            lr.status,
            lr.power,
            fl.recorded_at
        FROM light_readings lr
        JOIN floor_live_readings fl
            ON lr.reading_id = fl.id
        WHERE fl.floor_number = :floor_number
        ORDER BY fl.recorded_at DESC
        LIMIT :limit
    """)

    with engine.connect() as connection:
        result = connection.execute(
            query,
            {
                "floor_number": floor_number,
                "limit": limit
            }
        )

        return [dict(row._mapping) for row in result]


if __name__ == "__main__":

    for floor in [1, 2]:

        print(f"\n========== FLOOR {floor} ==========")

        energy_data = get_recent_floor_readings(floor, 5)

        print("\nEnergy Readings:")
        for reading in energy_data:
            print(reading)

        light_data = get_recent_light_readings(floor, 5)

        print("\nLighting Readings:")
        for reading in light_data:
            print(reading)
