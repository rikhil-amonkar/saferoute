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

const TRANSIT_FIELD_MASK = [
    "routes.duration",
    "routes.distanceMeters",
    "routes.polyline",
    "routes.legs.polyline",
    "routes.legs.steps.polyline",
    "routes.legs.steps.travelMode",
    "routes.legs.steps.transitDetails",
    "routes.legs.steps.transitDetails.stopDetails",
    "routes.legs.steps.transitDetails.stopDetails.departureStop",
    "routes.legs.steps.transitDetails.stopDetails.arrivalStop",
    "routes.legs.duration",
    "routes.legs.distanceMeters",
    "routes.legs.steps.distanceMeters",
].join(",");

/** Google Routes API v2 stop location (shape varies slightly by SDK). */
function pullStopLatLng(stop) {
    if (!stop) return null;
    const loc = stop.location || stop.Location;
    const ll = loc?.latLng || loc?.LatLng;
    if (!ll) return null;
    const lat = ll.latitude ?? ll.lat;
    const lng = ll.longitude ?? ll.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
}

/**
 * Parse one Routes API v2 transit route into the shape used by scoreOneRoute.
 * @returns {object|null}
 */
function buildTransitRouteDataFromRoutesApiRoute(route) {
    if (!route) return null;

    const durationSec = parseDuration(route.duration);
    const distanceM = route.distanceMeters || 0;

    const fullCoords = [];
    const walkingCoords = [];
    const transitSegments = [];
    const routeSegments = [];
    const stopPointDedup = new Map();

    function addTransitStopPt(lat, lng) {
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
        if (stopPointDedup.has(key)) return;
        stopPointDedup.set(key, { lat, lng });
    }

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
                const depStop = td.stopDetails?.departureStop || td.stopDetails?.DepartureStop;
                const arrStop = td.stopDetails?.arrivalStop || td.stopDetails?.ArrivalStop;
                const depLL = pullStopLatLng(depStop);
                const arrLL = pullStopLatLng(arrStop);
                if (depLL) addTransitStopPt(depLL.lat, depLL.lng);
                if (arrLL) addTransitStopPt(arrLL.lat, arrLL.lng);

                const segInfo = {
                    vehicle_type: vehicle.type || 'TRANSIT',
                    vehicle_name: vehicle.name?.text || vehicle.type || 'Transit',
                    line_name: line.nameShort || line.name || '',
                    line_color: line.color || null,
                    num_stops: td.stopCount || 0,
                    departure_stop: depStop?.name || depStop?.Name || '',
                    arrival_stop: arrStop?.name || arrStop?.Name || '',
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
        return null;
    }

    if (fullCoords.length < 2) {
        console.warn('[googleMaps] Routes API transit route has insufficient polyline data');
        return null;
    }

    const walkGeoJSON =
        walkingCoords.length > 1
            ? { type: "LineString", coordinates: walkingCoords }
            : null;

    const walkDistM = walkingCoords.length > 1 ? estimateGeoJSONLength(walkingCoords) : 0;

    const transit_stop_locations = Array.from(stopPointDedup.values());

    return {
        distanceMeters: distanceM,
        timeSeconds: durationSec,
        walkingDistanceMeters: walkDistM,
        geoJSONLineString: { type: "LineString", coordinates: fullCoords },
        // Omit placeholder coords — null forces crime scoring to use full itinerary (see safety.js pickScoringGeometry)
        walkingGeoJSONLineString: walkGeoJSON || undefined,
        travel_mode: 'transit',
        transit_segments: transitSegments,
        route_segments: routeSegments,
        /** For station-area crime buffers (see safety.js combinedRouteScoreQuery $2). */
        transit_stop_locations,
    };
}

function transitRouteFingerprint(routeData) {
    const segs = routeData.transit_segments || [];
    return segs.map(s => `${s.vehicle_type}|${String(s.line_name)}|${s.num_stops}`).join('>');
}

/**
 * @param {{ lat: number, lng: number }} originCoords
 * @param {{ lat: number, lng: number }} destCoords
 * @param {string} routingPreference FEWER_TRANSFERS | LESS_WALKING
 */
async function fetchTransitRoutesBatch(originCoords, destCoords, apiKey, routingPreference, computeAlternativeRoutes) {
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
        computeAlternativeRoutes,
        transitPreferences: {
            routingPreference,
        },
    };

    try {
        const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Goog-Api-Key": apiKey,
                "X-Goog-FieldMask": TRANSIT_FIELD_MASK,
            },
            body: JSON.stringify(body),
        });

        if (!res.ok) {
            const errText = await res.text();
            console.warn(`[googleMaps] Routes API v2 transit error HTTP ${res.status}:`, errText.slice(0, 300));
            return [];
        }
        const data = await res.json();
        return data.routes || [];
    } catch (err) {
        console.warn('[googleMaps] Routes API v2 transit fetch failed:', err.message);
        return [];
    }
}

/**
 * Multiple SEPTA-relevant transit itineraries (Google GTFS includes bus, rail, subway, trolley).
 * Combines two routing preferences + alternative routes, deduped.
 * @param {{ originLatLng?: { lat: number, lng: number }, destLatLng?: { lat: number, lng: number } }} [options]
 */
async function getTransitRoutes(origin, destination, options = {}) {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) return [];

    let originCoords = options.originLatLng;
    let destCoords = options.destLatLng;
    if (!originCoords) {
        originCoords = await geocodeAddress(origin);
    }
    if (!destCoords) {
        destCoords = await geocodeAddress(destination);
    }
    if (!originCoords || !destCoords) {
        console.warn('[googleMaps] Could not geocode for transit routes');
        return [];
    }

    const batches = [
        ["FEWER_TRANSFERS", true],
        ["LESS_WALKING", true],
    ];

    const out = [];
    const seen = new Set();

    for (const [pref, alt] of batches) {
        const routes = await fetchTransitRoutesBatch(originCoords, destCoords, apiKey, pref, alt);
        for (const route of routes) {
            const built = buildTransitRouteDataFromRoutesApiRoute(route);
            if (!built) continue;
            const fp = transitRouteFingerprint(built);
            if (seen.has(fp)) continue;
            seen.add(fp);
            out.push(built);
        }
    }

    if (out.length > 0) {
        const sample = out[0];
        console.log(`[googleMaps] Transit routes: ${out.length} unique (e.g. ${sample.transit_segments?.length || 0} transit legs)`);
    }

    return out;
}

/**
 * Single best transit route (backward compatible).
 * @param {{ originLatLng?: { lat: number, lng: number }, destLatLng?: { lat: number, lng: number } }} [options]
 */
async function getTransitRoute(origin, destination, options = {}) {
    const all = await getTransitRoutes(origin, destination, options);
    return all[0] || null;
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

module.exports = { getRouteData, getTransitRoute, getTransitRoutes };
