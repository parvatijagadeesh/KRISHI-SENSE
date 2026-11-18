import requests
from datetime import datetime, timezone, timedelta


def get_nasa_data(latitude, longitude):
    """
    Fetches daily environmental data from the NASA POWER API for the
    given coordinates. Returns a dict of parameter -> {date: value}
    or None if the request fails.
    """

    # NASA POWER data has about a 2-3 day lag.
    # Fetch the last 14 days to ensure we get valid readings.
    end_date = datetime.now(timezone.utc).date() - timedelta(days=2)
    start_date = end_date - timedelta(days=12)

    url = "https://power.larc.nasa.gov/api/temporal/daily/point"

    params = {
        "parameters": "T2M,PRECTOTCORR,RH2M,WS2M",
        "community": "AG",
        "longitude": round(longitude, 4),
        "latitude": round(latitude, 4),
        "start": start_date.strftime("%Y%m%d"),
        "end": end_date.strftime("%Y%m%d"),
        "format": "JSON"
    }

    try:
        response = requests.get(url, params=params, timeout=45)
        response.raise_for_status()
    except requests.exceptions.ConnectionError:
        return None
    except requests.exceptions.Timeout:
        return None
    except requests.exceptions.HTTPError:
        return None
    except Exception:
        return None

    try:
        result = response.json()
        parameters = result["properties"]["parameter"]
    except (ValueError, KeyError):
        return None

    def get_values(name):
        """
        Returns an ordered dict of { 'DD MMM YYYY': value } for the
        given parameter, excluding -999 fill values.
        """
        raw = parameters.get(name, {})
        cleaned = {}
        for date_key, value in sorted(raw.items()):
            if value is None:
                continue
            # NASA uses -999 and -999.0 as fill/missing indicators
            try:
                fval = float(value)
            except (TypeError, ValueError):
                continue
            if fval <= -998:
                continue
            # Format date from YYYYMMDD to "DD Mon YYYY"
            try:
                formatted_date = datetime.strptime(
                    date_key, "%Y%m%d").strftime("%d %b %Y")
            except ValueError:
                formatted_date = date_key
            cleaned[formatted_date] = round(fval, 2)
        return cleaned

    data = {
        "temperature": get_values("T2M"),
        "rainfall": get_values("PRECTOTCORR"),
        "humidity": get_values("RH2M"),
        "wind_speed": get_values("WS2M")
    }

    return data
