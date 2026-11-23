"""The T Stops, and finding the nearest one to an event"""

import math

import settings
from shared_data import STOPS  # shared/stops.json, also read by the site


def haversine_dist(lat1, lon1, lat2, lon2):
    """Calculate the great circle distance between two points on the earth (specified in decimal degrees)"""
    # Convert decimal degrees to radians
    lat1, lon1, lat2, lon2 = map(math.radians, [lat1, lon1, lat2, lon2])

    # Haversine formula
    dlon = lon2 - lon1
    dlat = lat2 - lat1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    c = 2 * math.asin(math.sqrt(a))
    r = 6371000  # Radius of earth in meters
    return c * r
def nearest_stop(lat, lng):
    """Find the nearest T stop to a given event"""
    best = min(STOPS, key=lambda stop: haversine_dist(lat, lng, stop["lat"], stop["lng"]))
    return best, haversine_dist(lat, lng, best["lat"], best["lng"])

def where(lat, lng):
    """The nearest stop's details for a point, or None if it's too far.
 
    Returns the columns the site shows: stop, line, neighborhood and
    walk_minutes.
    """
    stop, meters = nearest_stop(lat, lng)
    if meters > settings.MAX_WALK_METERS:
        return None
    return {
        "stop": stop["name"],
        "line": stop["line"],
        "neighborhood": stop["area"],
        "walk_minutes": max(1, math.ceil(meters / settings.WALK_METERS_PER_MINUTE)),
    }
