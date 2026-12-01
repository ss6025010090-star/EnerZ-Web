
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


def get_recent_floor_readings(floor_number, days=30, data_source="simulation"):
    """
    Retrieve energy readings for a specific floor,
    data source, and number of days.
    """

    engine = get_analysis_database_engine()

    query = text("""
        SELECT
            energy_today,
            recorded_at,
            meter_energy
        FROM floor_live_readings
        WHERE floor_number = :floor_number
          AND data_source = :data_source
          AND recorded_at >= NOW() - (:days * INTERVAL '1 day')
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
