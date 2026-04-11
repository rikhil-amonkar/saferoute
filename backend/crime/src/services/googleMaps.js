const { Client } = require("@googlemaps/google-maps-services-js");
const polyline = require("@mapbox/polyline");
const client = new Client({});

async function getRouteData(origin, destination) {
    const response = await client.directions({
        params: {
            origin: origin,
            destination: destination,
            mode: 'walking',
            key: process.env.GOOGLE_MAPS_API_KEY
        }
    });

    if (response.data.status !== 'OK') {
        throw new Error(`Google Maps Error: ${response.data.status}`);
    }

    const route = response.data.routes[0];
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

module.exports = { getRouteData };
