import os
import sqlite3
import sys

# Absolute path so the DB is found no matter where the app is started from
DB_NAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'farewise.db')


def init_db():
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS rides (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT,
            vehicle TEXT NOT NULL,
            pickup TEXT NOT NULL,
            destination TEXT NOT NULL,
            distance REAL NOT NULL,
            duration INTEGER NOT NULL,
            estimated_fare INTEGER NOT NULL,
            quoted_fare INTEGER DEFAULT 0,
            money_saved INTEGER DEFAULT 0,
            traffic TEXT,
            time_of_day TEXT,
            ride_date TEXT,
            ride_time TEXT
        )
    ''')

    # Migration: older databases don't have user_id yet
    columns = [row[1] for row in cursor.execute('PRAGMA table_info(rides)')]
    if 'user_id' not in columns:
        cursor.execute('ALTER TABLE rides ADD COLUMN user_id TEXT')

    cursor.execute(
        'CREATE INDEX IF NOT EXISTS idx_rides_user ON rides(user_id)'
    )

    conn.commit()
    conn.close()


def purge_orphan_rides():
    """Delete old rides that have no owner (saved before login existed)."""
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute('DELETE FROM rides WHERE user_id IS NULL')
    removed = cursor.rowcount
    conn.commit()
    conn.close()
    return removed


if __name__ == '__main__':
    init_db()
    print('FareWise database initialized successfully!')
    if '--purge-orphans' in sys.argv:
        print(f'Removed {purge_orphan_rides()} ownerless rides.')