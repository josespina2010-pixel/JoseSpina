import type { SavedLocation, TravelMode } from '../types';

export function formatCoord(val: number, decimals = 6): string {
  return val.toFixed(decimals);
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function toDMS(deg: number, isLat: boolean): string {
  const absolute = Math.abs(deg);
  const d = Math.floor(absolute);
  const minutesNotTruncated = (absolute - d) * 60;
  const m = Math.floor(minutesNotTruncated);
  const s = ((minutesNotTruncated - m) * 60).toFixed(2);
  const dir = isLat ? (deg >= 0 ? 'N' : 'S') : deg >= 0 ? 'E' : 'W';
  return `${d}° ${String(m).padStart(2, '0')}' ${s.padStart(5, '0')}" ${dir}`;
}

export function latLngToOsmTile(lat: number, lng: number, zoom: number): { x: number; y: number; z: number } {
  const z = Math.max(0, Math.min(19, Math.round(zoom)));
  const n = Math.pow(2, z);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y, z };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function totalRouteDistanceKm(points: Array<{ lat: number; lng: number }>): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineKm(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
  }
  return total;
}

export function buildOpenStreetMapUrl(lat: number, lng: number, zoom = 16): string {
  const fLat = formatCoord(lat, 6);
  const fLng = formatCoord(lng, 6);
  const z = Math.max(1, Math.min(19, Math.round(zoom)));
  return `https://www.openstreetmap.org/?mlat=${fLat}&mlon=${fLng}#map=${z}/${fLat}/${fLng}`;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  const fLat = formatCoord(lat, 6);
  const fLng = formatCoord(lng, 6);
  return `https://www.google.com/maps/search/?api=1&query=${fLat},${fLng}`;
}

export function buildGoogleMapsDirectionsToPointUrl(
  lat: number,
  lng: number,
  travelMode: TravelMode = 'driving'
): string {
  const fLat = formatCoord(lat, 6);
  const fLng = formatCoord(lng, 6);
  return `https://www.google.com/maps/dir/?api=1&destination=${fLat},${fLng}&travelmode=${travelMode}`;
}

export function buildGoogleMapsStreetViewUrl(lat: number, lng: number): string {
  const fLat = formatCoord(lat, 6);
  const fLng = formatCoord(lng, 6);
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${fLat},${fLng}`;
}

export function buildGoogleMapsRouteUrl(
  points: Array<{ lat: number; lng: number }>,
  travelMode: TravelMode = 'driving',
  startFromCurrentLocation = false
): string | null {
  if (points.length === 0) return null;
  if (points.length === 1 && !startFromCurrentLocation) {
    return buildGoogleMapsPinUrl(points[0].lat, points[0].lng);
  }
  if (points.length === 1 && startFromCurrentLocation) {
    return buildGoogleMapsDirectionsToPointUrl(points[0].lat, points[0].lng, travelMode);
  }

  const origin = startFromCurrentLocation
    ? ''
    : `${formatCoord(points[0].lat, 6)},${formatCoord(points[0].lng, 6)}`;
  const destPoint = points[points.length - 1];
  const destination = `${formatCoord(destPoint.lat, 6)},${formatCoord(destPoint.lng, 6)}`;
  const waypointSlice = startFromCurrentLocation ? points.slice(0, -1) : points.slice(1, -1);
  const limitedWaypoints = waypointSlice.slice(0, 9);

  const params = new URLSearchParams();
  params.set('api', '1');
  if (origin) {
    params.set('origin', origin);
  }
  params.set('destination', destination);
  if (limitedWaypoints.length > 0) {
    params.set(
      'waypoints',
      limitedWaypoints.map((p) => `${formatCoord(p.lat, 6)},${formatCoord(p.lng, 6)}`).join('|')
    );
  }
  params.set('travelmode', travelMode);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Parses raw coordinates from decimal ("lat, lng"), Google Maps URLs,
 * OpenStreetMap URLs, or DMS strings ("34°36'13.4"S 58°22'53.7"W").
 */
export function parseCoordinateInput(raw: string): { lat: number; lng: number } | null {
  const text = raw.trim();
  if (!text) return null;

  // 1. Google Maps @lat,lng or ?query=lat,lng or ?q=lat,lng or !3dLAT!4dLNG
  const gmaps3d4d = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (gmaps3d4d) {
    const lat = Number(gmaps3d4d[1]);
    const lng = Number(gmaps3d4d[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const atMatch = text.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const queryMatch = text.match(/[?&](?:query|q|destination|origin|ll|mlat)=(-?\d+(?:\.\d+)?)(?:,|&mlon=)(-?\d+(?:\.\d+)?)/);
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 2. OpenStreetMap #map=Z/LAT/LNG
  const osmHash = text.match(/#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
  if (osmHash) {
    const lat = Number(osmHash[1]);
    const lng = Number(osmHash[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 3. DMS format: 40°25'00.4"N 3°42'13.6"W
  const dmsRegex = /(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([NSns])\s*[,;\s]+\s*(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([EWew])/;
  const dmsMatch = text.match(dmsRegex);
  if (dmsMatch) {
    const latSign = dmsMatch[4].toUpperCase() === 'S' ? -1 : 1;
    const lngSign = dmsMatch[8].toUpperCase() === 'W' ? -1 : 1;
    const lat = latSign * (Number(dmsMatch[1]) + Number(dmsMatch[2]) / 60 + Number(dmsMatch[3]) / 3600);
    const lng = lngSign * (Number(dmsMatch[5]) + Number(dmsMatch[6]) / 60 + Number(dmsMatch[7]) / 3600);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 4. Plain decimal pair: "-34.603722, -58.381592" or "-34.603722 -58.381592"
  const decMatch = text.match(/^(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (decMatch) {
    const lat = Number(decMatch[1]);
    const lng = Number(decMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

export function parseBulkLocationsText(text: string): Array<{ name: string; lat: number; lng: number; notes: string }> {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Try GeoJSON first
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const features =
        parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)
          ? parsed.features
          : Array.isArray(parsed)
          ? parsed
          : [];
      const out: Array<{ name: string; lat: number; lng: number; notes: string }> = [];
      for (let i = 0; i < features.length; i++) {
        const item = features[i];
        if (item?.type === 'Feature' && item?.geometry?.type === 'Point' && Array.isArray(item.geometry.coordinates)) {
          const [lng, lat] = item.geometry.coordinates;
          if (isValidLatLng(Number(lat), Number(lng))) {
            out.push({
              name: String(item.properties?.name || item.properties?.title || `Punto ${i + 1}`),
              lat: Number(lat),
              lng: Number(lng),
              notes: String(item.properties?.description || item.properties?.notes || ''),
            });
          }
        } else if (typeof item?.lat === 'number' && typeof item?.lng === 'number') {
          if (isValidLatLng(item.lat, item.lng)) {
            out.push({
              name: String(item.name || `Punto ${i + 1}`),
              lat: item.lat,
              lng: item.lng,
              notes: String(item.notes || ''),
            });
          }
        }
      }
      if (out.length > 0) return out;
    } catch {
      // Fallback to line-by-line parsing
    }
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const results: Array<{ name: string; lat: number; lng: number; notes: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip CSV header line
    if (i === 0 && /lat|latitud/i.test(line) && /lon|lng|longitud/i.test(line)) {
      continue;
    }

    const directCoords = parseCoordinateInput(line);
    if (directCoords) {
      results.push({
        name: `Ubicación importada ${results.length + 1}`,
        lat: directCoords.lat,
        lng: directCoords.lng,
        notes: '',
      });
      continue;
    }

    // CSV style: "Name, lat, lng" or "lat, lng, Name"
    const parts = line.split(/[,;\t]/).map((p) => p.trim().replace(/^["']|["']$/g, ''));
    if (parts.length >= 2) {
      let found = false;
      for (let j = 0; j < parts.length - 1; j++) {
        const a = Number(parts[j]);
        const b = Number(parts[j + 1]);
        if (parts[j] !== '' && parts[j + 1] !== '' && isValidLatLng(a, b)) {
          const remaining = parts.filter((_, idx) => idx !== j && idx !== j + 1).filter(Boolean);
          results.push({
            name: remaining[0] || `Ubicación importada ${results.length + 1}`,
            lat: a,
            lng: b,
            notes: remaining.slice(1).join(' · '),
          });
          found = true;
          break;
        }
      }
      if (found) continue;
    }
  }

  return results;
}

export function categoryLabel(cat: SavedLocation['category']): string {
  switch (cat) {
    case 'trabajo':
      return 'Trabajo';
    case 'ruta':
      return 'Parada de ruta';
    case 'logistica':
      return 'Logística';
    case 'turismo':
      return 'Interés';
    default:
      return 'General';
  }
}
