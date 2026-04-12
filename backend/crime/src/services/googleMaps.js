const { Client } = require("@googlemaps/google-maps-services-js");
const polyline = require("@mapbox/polyline");
const client = new Client({});

function parseRoute(route) {
    const distanceMeters = route.legs[0].distance.value;
    const timeSeconds = route.legs[0].duration.value;
    const decodedPath = polyline.decode(route.overview_polyline.points);
    const geoJsonCoordinates = decodedPath.map(coord => [coord[1], coord[0]]);

    return {
        distanceMeters,
        timeSeconds,
        geoJSONLineString: { type: "LineString", coordinates: geoJsonCoordinates }
    };
}

/**
 * @param {string} origin - address or "lat,lng"
 * @param {string} destination - address or "lat,lng"
 * @param {{ originLatLng?: { lat: number, lng: number }, destLatLng?: { lat: number, lng: number } }} [options] - if set, skips address resolution for Directions (coords from main backend)
 */
function maxWalkingRoutesFromEnv() {
    const raw = process.env.CRIME_MAX_WALKING_ROUTES;
    const n = raw != null && raw !== '' ? parseInt(raw, 10) : 2;
    if (!Number.isFinite(n) || n < 1) return 2;
    return Math.min(3, n);
}

async function getRouteData(origin, destination, options = {}) {
    const o =
        options.originLatLng != null
            ? `${options.originLatLng.lat},${options.originLatLng.lng}`
            : origin;
    const d =
        options.destLatLng != null
            ? `${options.destLatLng.lat},${options.destLatLng.lng}`
            : destination;
    const useAlternatives = process.env.CRIME_DIRECTIONS_ALTERNATIVES !== 'false';
    const maxRoutes = maxWalkingRoutesFromEnv();
    const response = await client.directions({
        params: {
            origin: o,
            destination: d,
            mode: 'walking',
            alternatives: useAlternatives,
            key: process.env.GOOGLE_MAPS_API_KEY
        }
    });

    if (response.data.status !== 'OK') {
        throw new Error(`Google Maps Error: ${response.data.status}`);
    }

    const routes = response.data.routes || [];
    const sliced = useAlternatives ? routes.slice(0, maxRoutes) : routes;
    return sliced.map(r => ({
        ...parseRoute(r),
        travel_mode: 'walking',
        transit_segments: [],
    }));
}

/**
 * Geocode an address string to {lat, lng} via Directions API.
 * We need coords for the Routes API v2 which requires lat/lng, not address strings.
 */
async function geocodeAddress(address) {
    const response = await client.geocode({
        params: { address, key: process.env.GOOGLE_MAPS_API_KEY }
    });
    if (response.data.status !== 'OK' || !response.data.results.length) {
        return null;
    }
    const loc = response.data.results[0].geometry.location;
    return { lat: loc.lat, lng: loc.lng };
}

/**
 * Fetch transit route using Google Routes API v2 (computeRoutes).
 * Returns the full polyline, walking-only polyline, and transit segment details.
 */
/**
 * @param {{ originLatLng?: { lat: number, lng: number }, destLatLng?: { lat: number, lng: number } }} [options]
 */
async function getTransitRoute(origin, destination, options = {}) {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) return null;

    let originCoords = options.originLatLng;
    let destCoords = options.destLatLng;
    if (!originCoords) {
        originCoords = await geocodeAddress(origin);
    }
    if (!destCoords) {
        destCoords = await geocodeAddress(destination);
    }
    if (!originCoords || !destCoords) {
        console.warn('[googleMaps] Could not geocode for transit route');
        return null;
    }

    const body = {
        origin: {
            location: {
                latLng: { latitude: originCoords.lat, longitude: originCoords.lng }
            }
        },
        destination: {
            location: {
                latLng: { latitude: destCoords.lat, longitude: destCoords.lng }
            }
        },
        travelMode: "TRANSIT",
        departureTime: new Date().toISOString(),
        computeAlternativeRoutes: false,
        transitPreferences: {
            routingPreference: "FEWER_TRANSFERS",
        },
    };

    const fieldMask = [
        "routes.duration",
        "routes.distanceMeters",
        "routes.polyline",
        "routes.legs.polyline",
        "routes.legs.steps.polyline",
        "routes.legs.steps.travelMode",
        "routes.legs.steps.transitDetails",
        "routes.legs.duration",
        "routes.legs.distanceMeters",
        "routes.legs.steps.distanceMeters",
    ].join(",");

    let data;
    try {
        const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Goog-Api-Key": apiKey,
                "X-Goog-FieldMask": fieldMask,
            },
            body: JSON.stringify(body),
        });

        if (!res.ok) {
            const errText = await res.text();
            console.warn(`[googleMaps] Routes API v2 transit error HTTP ${res.status}:`, errText.slice(0, 300));
            return null;
        }
        data = await res.json();
    } catch (err) {
        console.warn('[googleMaps] Routes API v2 transit fetch failed:', err.message);
        return null;
    }

    const routes = data.routes;
    if (!routes || !routes.length) {
        console.warn('[googleMaps] Routes API v2 returned no transit routes');
        return null;
    }

    const route = routes[0];
    const durationSec = parseDuration(route.duration);
    const distanceM = route.distanceMeters || 0;

    const fullCoords = [];
    const walkingCoords = [];
    const transitSegments = [];
    const routeSegments = [];

    for (const leg of (route.legs || [])) {
        for (const step of (leg.steps || [])) {
            const stepCoords = decodePolylineFromStep(step);
            fullCoords.push(...stepCoords);

            if (step.travelMode === "WALK") {
                walkingCoords.push(...stepCoords);
                if (stepCoords.length >= 2) {
                    routeSegments.push({
                        mode: 'walking',
                        coordinates: stepCoords,
                        distance_meters: step.distanceMeters || 0,
                        duration_seconds: parseDuration(step.duration) || 0,
                    });
                }
            } else if (step.travelMode === "TRANSIT" && step.transitDetails) {
                const td = step.transitDetails;
                const line = td.transitLine || {};
                const vehicle = line.vehicle || {};

                const segInfo = {
                    vehicle_type: vehicle.type || 'TRANSIT',
                    vehicle_name: vehicle.name?.text || vehicle.type || 'Transit',
                    line_name: line.nameShort || line.name || '',
                    line_color: line.color || null,
                    num_stops: td.stopCount || 0,
                    departure_stop: td.stopDetails?.departureStop?.name || '',
                    arrival_stop: td.stopDetails?.arrivalStop?.name || '',
                    departure_time: td.stopDetails?.departureTime || null,
                    arrival_time: td.stopDetails?.arrivalTime || null,
                    duration_seconds: parseDuration(step.duration) || 0,
                    distance_meters: step.distanceMeters || 0,
                };
                transitSegments.push(segInfo);

                if (stepCoords.length >= 2) {
                    routeSegments.push({
                        mode: 'riding',
                        coordinates: stepCoords,
                        line_name: segInfo.line_name,
                        vehicle_type: segInfo.vehicle_type,
                        line_color: segInfo.line_color,
                    });
                }
            }
        }
    }

    if (transitSegments.length === 0) {
        console.log('[googleMaps] Routes API transit route has no transit segments, skipping');
        return null;
    }

    if (fullCoords.length < 2) {
        console.warn('[googleMaps] Routes API transit route has insufficient polyline data');
        return null;
    }

    const walkGeoJSON = walkingCoords.length > 1
        ? { type: "LineString", coordinates: walkingCoords }
        : { type: "LineString", coordinates: [[0, 0]] };

    const walkDistM = walkingCoords.length > 1 ? estimateGeoJSONLength(walkingCoords) : 0;

    console.log(`[googleMaps] Routes API transit: ${fullCoords.length} pts, ${transitSegments.length} transit segs, ${walkingCoords.length} walking pts`);

    return {
        distanceMeters: distanceM,
        timeSeconds: durationSec,
        walkingDistanceMeters: walkDistM,
        geoJSONLineString: { type: "LineString", coordinates: fullCoords },
        walkingGeoJSONLineString: walkGeoJSON,
        travel_mode: 'transit',
        transit_segments: transitSegments,
        route_segments: routeSegments,
    };
}

function decodePolylineFromStep(step) {
    const poly = step.polyline;
    if (!poly) return [];

    if (poly.encodedPolyline) {
        return polyline.decode(poly.encodedPolyline)
            .map(coord => [coord[1], coord[0]]);
    }

    if (poly.geoJsonLinestring?.coordinates) {
        return poly.geoJsonLinestring.coordinates;
    }

    return [];
}

function parseDuration(d) {
    if (!d) return 0;
    if (typeof d === 'number') return d;
    if (typeof d === 'string' && d.endsWith('s')) {
        return parseInt(d.slice(0, -1), 10) || 0;
    }
    return 0;
}

function estimateGeoJSONLength(coords) {
    let total = 0;
    for (let i = 1; i < coords.length; i++) {
        const [lng1, lat1] = coords[i - 1];
        const [lng2, lat2] = coords[i];
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLng = (lng2 - lng1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng / 2) ** 2;
        total += 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
    return Math.round(total);
}

module.exports = { getRouteData, getTransitRoute };
