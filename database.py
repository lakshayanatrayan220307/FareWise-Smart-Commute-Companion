import os
import sys
import psycopg2


def get_db_connection():
    """Connect to the Supabase PostgreSQL database."""
    database_url = os.environ.get("DATABASE_URL")

    if not database_url:
        raise RuntimeError(
            "DATABASE_URL is missing. Configure it in your environment."
        )

    return psycopg2.connect(database_url, sslmode="require")


def init_db():
    """Create the rides and profiles tables if they don't exist."""
    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS rides (
                    id BIGSERIAL PRIMARY KEY,
                    user_id TEXT,
                    vehicle TEXT NOT NULL,
                    pickup TEXT NOT NULL,
                    destination TEXT NOT NULL,
                    distance DOUBLE PRECISION NOT NULL,
                    duration INTEGER NOT NULL,
                    estimated_fare INTEGER NOT NULL,
                    quoted_fare INTEGER DEFAULT 0,
                    money_saved INTEGER DEFAULT 0,
                    traffic TEXT,
                    time_of_day TEXT,
                    ride_date TEXT,
                    ride_time TEXT
                )
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_rides_user
                ON rides(user_id)
            """)

            # One profile per logged-in user
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS profiles (
                    user_id TEXT PRIMARY KEY,
                    full_name TEXT DEFAULT '',
                    gender TEXT DEFAULT '',
                    phone TEXT DEFAULT '',
                    home_address TEXT DEFAULT '',
                    emergency_name TEXT DEFAULT '',
                    emergency_phone TEXT DEFAULT '',
                    emergency_relation TEXT DEFAULT '',
                    photo TEXT DEFAULT '',
                    created_at TIMESTAMPTZ DEFAULT now(),
                    updated_at TIMESTAMPTZ DEFAULT now()
                )
            """)

        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


def purge_orphan_rides():
    """Delete rides that have no associated user."""
    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "DELETE FROM rides WHERE user_id IS NULL"
            )
            removed = cursor.rowcount

        conn.commit()
        return removed

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


if __name__ == "__main__":
    init_db()
    print("FareWise PostgreSQL database initialized successfully!")

    if "--purge-orphans" in sys.argv:
        print(
            f"Removed {purge_orphan_rides()} ownerless rides."
        )