from functools import wraps

import requests
from flask import Flask, request, jsonify, send_from_directory, g
from flask_cors import CORS
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests

from database import init_db, DB_NAME
import sqlite3

app = Flask(__name__)
CORS(app)

# Must match your Firebase project ID
FIREBASE_PROJECT_ID = 'farewise-68ac8'

# Create / migrate the table on every startup (works on Render too)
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
    expected_issuer = f'https://securetoken.google.com/{FIREBASE_PROJECT_ID}'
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
        g.uid = claims['sub']   # the user's unique Firebase ID
        return view(*args, **kwargs)
    return wrapper


# --------------------------------------------------
# Database Connection
# --------------------------------------------------
def get_db_connection():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn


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
# Health Check
# --------------------------------------------------
@app.route('/api/health')
def health():
    return jsonify({
        'status': 'success',
        'message': 'FareWise API is running'
    })


# --------------------------------------------------
# GET MY RIDES (only the logged-in user's rides)
# --------------------------------------------------
@app.route('/api/rides', methods=['GET'])
@login_required
def get_rides():
    conn = get_db_connection()
    rides = conn.execute(
        'SELECT * FROM rides WHERE user_id = ? ORDER BY id DESC',
        (g.uid,)
    ).fetchall()
    conn.close()
    return jsonify([dict(ride) for ride in rides])


# --------------------------------------------------
# ADD NEW RIDE (owned by the logged-in user)
# --------------------------------------------------
@app.route('/api/rides', methods=['POST'])
@login_required
def add_ride():
    data = request.get_json(silent=True) or {}

    required = ['vehicle', 'pickup', 'destination',
                'distance', 'duration', 'estimated_fare']
    missing = [f for f in required if data.get(f) in (None, '')]
    if missing:
        return jsonify({'error': 'Missing fields: ' + ', '.join(missing)}), 400

    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('''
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ''', (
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
    ))
    conn.commit()
    new_id = cursor.lastrowid
    conn.close()

    return jsonify({
        'message': 'Ride saved successfully',
        'id': new_id
    }), 201


# --------------------------------------------------
# DELETE ONE RIDE (only if it belongs to me)
# --------------------------------------------------
@app.route('/api/rides/<int:ride_id>', methods=['DELETE'])
@login_required
def delete_ride(ride_id):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        'DELETE FROM rides WHERE id = ? AND user_id = ?',
        (ride_id, g.uid)
    )
    conn.commit()
    deleted = cursor.rowcount
    conn.close()

    if deleted == 0:
        return jsonify({'error': 'Ride not found'}), 404
    return jsonify({'message': 'Ride deleted successfully'})


# --------------------------------------------------
# DELETE ALL MY RIDES (Clear History)
# --------------------------------------------------
@app.route('/api/rides', methods=['DELETE'])
@login_required
def delete_all_rides():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('DELETE FROM rides WHERE user_id = ?', (g.uid,))
    conn.commit()
    deleted = cursor.rowcount
    conn.close()
    return jsonify({'message': 'History cleared', 'deleted': deleted})


# --------------------------------------------------
# Run Server
# --------------------------------------------------
if __name__ == '__main__':
    app.run(debug=True)