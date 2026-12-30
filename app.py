import re
from functools import wraps

import requests
from flask import Flask, request, jsonify, send_from_directory, g
from flask_cors import CORS
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from psycopg2.extras import RealDictCursor

from database import init_db, get_db_connection


app = Flask(__name__)
CORS(app)

# Profile photos are sent as small base64 images, so allow ~1 MB requests
app.config['MAX_CONTENT_LENGTH'] = 1_000_000

# Firebase project ID
FIREBASE_PROJECT_ID = 'farewise-68ac8'


# Initialize PostgreSQL database
init_db()


# --------------------------------------------------
# Firebase token verification
# --------------------------------------------------

try:
    import cachecontrol
    _session = cachecontrol.CacheControl(requests.Session())
except ImportError:
    _session = requests.Session()

_google_request = google_requests.Request(session=_session)


def verify_firebase_token(token):
    claims = id_token.verify_firebase_token(
        token,
        _google_request,
        audience=FIREBASE_PROJECT_ID,
        clock_skew_in_seconds=10
    )

    if not claims:
        raise ValueError('Empty token')

    expected_issuer = (
        f'https://securetoken.google.com/{FIREBASE_PROJECT_ID}'
    )

    if claims.get('iss') != expected_issuer:
        raise ValueError('Wrong issuer')

    return claims


def login_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        header = request.headers.get('Authorization', '')

        if not header.startswith('Bearer '):
            return jsonify({'error': 'Missing login token'}), 401

        token = header[7:].strip()

        try:
            claims = verify_firebase_token(token)
        except Exception as error:
            print('Token verification failed:', error)
            return jsonify({'error': 'Invalid or expired token'}), 401

        g.uid = claims['sub']

        return view(*args, **kwargs)

    return wrapper


# --------------------------------------------------
# Home Route
# --------------------------------------------------

@app.route('/')
def home():
    return 'FareWise Backend Running Successfully!'


# --------------------------------------------------
# SERVE FRONTEND PAGES
# --------------------------------------------------

@app.route('/estimate')
def estimate_page():
    return send_from_directory('frontend', 'estimate.html')


@app.route('/history')
def history_page():
    return send_from_directory('frontend', 'history.html')


@app.route('/tracker')
def tracker_page():
    return send_from_directory('frontend', 'tracker.html')


# --------------------------------------------------
# SERVE CSS / JS / IMAGES
# --------------------------------------------------

@app.route('/frontend/<path:filename>')
def frontend_files(filename):
    return send_from_directory('frontend', filename)


# --------------------------------------------------
# HEALTH CHECK
# --------------------------------------------------

@app.route('/api/health')
def health():
    return jsonify({
        'status': 'success',
        'message': 'FareWise API is running'
    })


# ==================================================
#                      RIDES
# ==================================================

# --------------------------------------------------
# GET MY RIDES
# --------------------------------------------------

@app.route('/api/rides', methods=['GET'])
@login_required
def get_rides():

    conn = get_db_connection()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute(
                '''
                SELECT * FROM rides
                WHERE user_id = %s
                ORDER BY id DESC
                ''',
                (g.uid,)
            )

            rides = cursor.fetchall()

        return jsonify([dict(ride) for ride in rides])

    finally:
        conn.close()


# --------------------------------------------------
# ADD NEW RIDE
# --------------------------------------------------

@app.route('/api/rides', methods=['POST'])
@login_required
def add_ride():

    data = request.get_json(silent=True) or {}

    required = [
        'vehicle',
        'pickup',
        'destination',
        'distance',
        'duration',
        'estimated_fare'
    ]

    missing = [
        field for field in required
        if data.get(field) in (None, '')
    ]

    if missing:
        return jsonify({
            'error': 'Missing fields: ' + ', '.join(missing)
        }), 400

    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:

            cursor.execute(
                '''
                INSERT INTO rides (
                    user_id,
                    vehicle,
                    pickup,
                    destination,
                    distance,
                    duration,
                    estimated_fare,
                    quoted_fare,
                    money_saved,
                    traffic,
                    time_of_day,
                    ride_date,
                    ride_time
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s
                )
                RETURNING id
                ''',
                (
                    g.uid,
                    data['vehicle'],
                    data['pickup'],
                    data['destination'],
                    data['distance'],
                    data['duration'],
                    data['estimated_fare'],
                    data.get('quoted_fare', 0),
                    data.get('money_saved', 0),
                    data.get('traffic', ''),
                    data.get('time_of_day', ''),
                    data.get('ride_date', ''),
                    data.get('ride_time', '')
                )
            )

            new_id = cursor.fetchone()[0]

        conn.commit()

        return jsonify({
            'message': 'Ride saved successfully',
            'id': new_id
        }), 201

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# --------------------------------------------------
# DELETE ONE RIDE
# --------------------------------------------------

@app.route('/api/rides/<int:ride_id>', methods=['DELETE'])
@login_required
def delete_ride(ride_id):

    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:

            cursor.execute(
                '''
                DELETE FROM rides
                WHERE id = %s AND user_id = %s
                ''',
                (ride_id, g.uid)
            )

            deleted = cursor.rowcount

        conn.commit()

        if deleted == 0:
            return jsonify({'error': 'Ride not found'}), 404

        return jsonify({
            'message': 'Ride deleted successfully'
        })

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# --------------------------------------------------
# DELETE ALL MY RIDES
# --------------------------------------------------

@app.route('/api/rides', methods=['DELETE'])
@login_required
def delete_all_rides():

    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:

            cursor.execute(
                '''
                DELETE FROM rides
                WHERE user_id = %s
                ''',
                (g.uid,)
            )

            deleted = cursor.rowcount

        conn.commit()

        return jsonify({
            'message': 'History cleared',
            'deleted': deleted
        })

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# ==================================================
#                     PROFILE
# ==================================================

PROFILE_FIELDS = [
    'full_name', 'gender', 'phone', 'home_address',
    'emergency_name', 'emergency_phone', 'emergency_relation', 'photo'
]

# Maximum text length of each field
PROFILE_LIMITS = {
    'full_name': 60,
    'phone': 20,
    'home_address': 200,
    'emergency_name': 60,
    'emergency_phone': 20,
    'emergency_relation': 30,
}

ALLOWED_GENDERS = {'', 'Male', 'Female', 'Other', 'Prefer not to say'}
PHONE_RE = re.compile(r'^[0-9+()\-\s]{7,20}$')
PHOTO_PREFIXES = (
    'data:image/jpeg;base64,',
    'data:image/png;base64,',
    'data:image/webp;base64,',
)
MAX_PHOTO_CHARS = 400_000


def validate_profile(data):
    """Checks only the fields that were sent. Returns (clean, error)."""
    clean = {}

    for key in PROFILE_FIELDS:
        if key not in data:
            continue

        value = data[key]

        if value is None:
            value = ''

        if not isinstance(value, str):
            return None, f'{key} must be text'

        value = value.strip()

        if key == 'photo':
            if value and (
                not value.startswith(PHOTO_PREFIXES)
                or len(value) > MAX_PHOTO_CHARS
            ):
                return None, 'Invalid or too large photo'

        elif key == 'gender':
            if value not in ALLOWED_GENDERS:
                return None, 'Invalid gender value'

        else:
            if len(value) > PROFILE_LIMITS[key]:
                return None, f'{key} is too long'

            if key in ('phone', 'emergency_phone') and value \
                    and not PHONE_RE.match(value):
                return None, f'Invalid {key.replace("_", " ")}'

        clean[key] = value

    return clean, None


def profile_to_dict(row):
    profile = {key: '' for key in PROFILE_FIELDS}
    profile['updated_at'] = None

    if row is not None:
        for key in PROFILE_FIELDS:
            profile[key] = row[key] or ''

        if row['updated_at'] is not None:
            profile['updated_at'] = row['updated_at'].isoformat()

    return profile


# --------------------------------------------------
# GET MY PROFILE
# --------------------------------------------------

@app.route('/api/profile', methods=['GET'])
@login_required
def get_profile():

    conn = get_db_connection()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute(
                'SELECT * FROM profiles WHERE user_id = %s',
                (g.uid,)
            )

            row = cursor.fetchone()

        return jsonify(profile_to_dict(row))

    finally:
        conn.close()


# --------------------------------------------------
# UPDATE MY PROFILE (only the fields that are sent)
# --------------------------------------------------

@app.route('/api/profile', methods=['PUT'])
@login_required
def update_profile():

    data = request.get_json(silent=True) or {}

    clean, error = validate_profile(data)

    if error:
        return jsonify({'error': error}), 400

    if not clean:
        return jsonify({'error': 'Nothing to update'}), 400

    # Column names come from the fixed whitelist above, never from the user
    columns = list(clean.keys())

    names = ', '.join(['user_id'] + columns)
    marks = ', '.join(['%s'] * (len(columns) + 1))
    updates = ', '.join(f'{col} = EXCLUDED.{col}' for col in columns)

    conn = get_db_connection()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute(
                f'''
                INSERT INTO profiles ({names})
                VALUES ({marks})
                ON CONFLICT (user_id) DO UPDATE
                SET {updates}, updated_at = now()
                RETURNING *
                ''',
                [g.uid] + [clean[col] for col in columns]
            )

            row = cursor.fetchone()

        conn.commit()

        return jsonify(profile_to_dict(row))

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# --------------------------------------------------
# DELETE MY PROFILE AND ALL MY RIDES (Delete account)
# --------------------------------------------------

@app.route('/api/profile', methods=['DELETE'])
@login_required
def delete_profile():

    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:

            cursor.execute(
                'DELETE FROM rides WHERE user_id = %s',
                (g.uid,)
            )

            cursor.execute(
                'DELETE FROM profiles WHERE user_id = %s',
                (g.uid,)
            )

        conn.commit()

        return jsonify({'message': 'Account data deleted'})

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# --------------------------------------------------
# RUN SERVER
# --------------------------------------------------

if __name__ == '__main__':
    app.run(debug=True)