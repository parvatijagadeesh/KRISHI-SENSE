from flask import Flask, render_template, request, jsonify
import requests
from nasa_api import get_nasa_data

app = Flask(__name__)


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/search_location", methods=["POST"])
def search_location():
    """
    Accepts JSON: { "place": "Mysore" }
    Returns JSON: { "latitude": ..., "longitude": ..., "place": "..." }
    Uses OpenStreetMap Nominatim for geocoding.
    """
    try:
        body = request.get_json(force=True, silent=True)
        if not body or not body.get("place", "").strip():
            return jsonify({"error": "Please enter a location name."}), 400

        place = body["place"].strip()

        nominatim_url = "https://nominatim.openstreetmap.org/search"
        params = {
            "q": place,
            "format": "json",
            "limit": 1
        }
        headers = {
            "User-Agent": "KrishiSenseApp/1.0 (smart-agriculture-monitor)"
        }

        resp = requests.get(nominatim_url, params=params,
                            headers=headers, timeout=10)
        resp.raise_for_status()
        results = resp.json()

        if not results:
            return jsonify({"error": f"Location '{place}' not found. Please try a different name."}), 404

        top = results[0]
        latitude = float(top["lat"])
        longitude = float(top["lon"])
        display_name = top.get("display_name", place)

        # Build a short, readable place name (first 2 parts of display_name)
        short_name_parts = display_name.split(",")
        short_name = ", ".join(p.strip() for p in short_name_parts[:2])

        return jsonify({
            "latitude": latitude,
            "longitude": longitude,
            "place": short_name,
            "display_name": display_name
        })

    except requests.exceptions.ConnectionError:
        return jsonify({"error": "Unable to connect to location service. Please check your internet connection."}), 503
    except requests.exceptions.Timeout:
        return jsonify({"error": "Location search timed out. Please try again."}), 504
    except Exception as exc:
        return jsonify({"error": f"Location search failed: {str(exc)}"}), 500


@app.route("/get_data", methods=["POST"])
def get_data():
    """
    Accepts JSON: { "latitude": ..., "longitude": ... }
    Returns JSON: { "data": { temperature: {...}, rainfall: {...}, ... } }
    """
    try:
        body = request.get_json(force=True, silent=True)
        if not body:
            return jsonify({"error": "Invalid request body."}), 400

        try:
            latitude = float(body.get("latitude"))
            longitude = float(body.get("longitude"))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid coordinates provided."}), 400

        if not (-90 <= latitude <= 90):
            return jsonify({"error": "Latitude must be between -90 and 90."}), 400
        if not (-180 <= longitude <= 180):
            return jsonify({"error": "Longitude must be between -180 and 180."}), 400

        data = get_nasa_data(latitude, longitude)

        if data is None:
            return jsonify({"error": "Unable to retrieve NASA POWER data. Please try again in a moment."}), 503

        return jsonify({"data": data})

    except Exception as exc:
        return jsonify({"error": f"Server error: {str(exc)}"}), 500


@app.route("/reverse_geocode", methods=["POST"])
def reverse_geocode():
    """
    Accepts JSON: { "latitude": ..., "longitude": ... }
    Returns JSON: { "place": "..." }
    Used after GPS detection to get a human-readable location name.
    """
    try:
        body = request.get_json(force=True, silent=True)
        if not body:
            return jsonify({"place": "Current Location"})

        lat = float(body.get("latitude", 0))
        lon = float(body.get("longitude", 0))

        nominatim_url = "https://nominatim.openstreetmap.org/reverse"
        params = {
            "lat": lat,
            "lon": lon,
            "format": "json"
        }
        headers = {
            "User-Agent": "KrishiSenseApp/1.0 (smart-agriculture-monitor)"
        }

        resp = requests.get(nominatim_url, params=params,
                            headers=headers, timeout=10)
        resp.raise_for_status()
        result = resp.json()

        address = result.get("address", {})
        city = (address.get("city") or address.get("town") or
                address.get("village") or address.get("county") or "")
        state = address.get("state", "")

        if city and state:
            place = f"{city}, {state}"
        elif city:
            place = city
        elif state:
            place = state
        else:
            display = result.get("display_name", "")
            place = display.split(",")[0].strip() if display else "Current Location"

        return jsonify({"place": place})

    except Exception:
        return jsonify({"place": "Current Location"})


if __name__ == "__main__":
    app.run(debug=True)
