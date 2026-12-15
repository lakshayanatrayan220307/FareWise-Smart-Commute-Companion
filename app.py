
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


# --------------------------------------------------
# RUN SERVER
# --------------------------------------------------

if __name__ == '__main__':
    app.run(debug=True)
