import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

interface SavedLocation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  zoom: number;
  address: string;
  notes: string;
  category: 'general' | 'trabajo' | 'ruta' | 'logistica' | 'turismo';
  selectedForRoute: boolean;
  createdAt: string;
  updatedAt: string;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'locations.json');

const SEED_LOCATIONS: SavedLocation[] = [
  {
    id: 'loc-sol-madrid',
    name: 'Puerta del Sol',
    lat: 40.416947,
    lng: -3.703528,
    zoom: 16,
    address: 'Puerta del Sol, Centro, 28013 Madrid, España',
    notes: 'Kilómetro cero · Punto de partida',
    category: 'ruta',
    selectedForRoute: true,
    createdAt: '2026-01-10T09:00:00.000Z',
    updatedAt: '2026-01-10T09:00:00.000Z',
  },
  {
    id: 'loc-plaza-mayor',
    name: 'Plaza Mayor',
    lat: 40.415363,
    lng: -3.707398,
    zoom: 16,
    address: 'Plaza Mayor, Centro, 28012 Madrid, España',
    notes: 'Parada intermedia verificada en WGS84',
    category: 'turismo',
    selectedForRoute: true,
    createdAt: '2026-01-10T09:05:00.000Z',
    updatedAt: '2026-01-10T09:05:00.000Z',
  },
  {
    id: 'loc-retiro-madrid',
    name: 'Puerta de Alcalá · El Retiro',
    lat: 40.419991,
    lng: -3.688737,
    zoom: 16,
    address: 'Plaza de la Independencia, 28001 Madrid, España',
    notes: 'Destino final conectado a Google Maps',
    category: 'ruta',
    selectedForRoute: true,
    createdAt: '2026-01-10T09:10:00.000Z',
    updatedAt: '2026-01-10T09:10:00.000Z',
  },
];

function ensureStorage(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(SEED_LOCATIONS, null, 2), 'utf8');
  }
}

function readLocations(): SavedLocation[] {
  ensureStorage();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocations(locations: SavedLocation[]): void {
  ensureStorage();
  fs.writeFileSync(DATA_FILE, JSON.stringify(locations, null, 2), 'utf8');
}

function isValidCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function roundCoord(val: number): number {
  return Number(val.toFixed(6));
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildGooglePinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

function buildOsmUrl(lat: number, lng: number, zoom = 16): string {
  const fLat = lat.toFixed(6);
  const fLng = lng.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${fLat}&mlon=${fLng}#map=${zoom}/${fLat}/${fLng}`;
}

function buildGoogleRouteUrl(
  points: SavedLocation[],
  mode = 'driving'
): string | null {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return buildGooglePinUrl(points[0].lat, points[0].lng);
  }
  const origin = `${points[0].lat.toFixed(6)},${points[0].lng.toFixed(6)}`;
  const destination = `${points[points.length - 1].lat.toFixed(6)},${points[points.length - 1].lng.toFixed(6)}`;
  const waypoints = points
    .slice(1, -1)
    .slice(0, 9)
    .map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`)
    .join('|');
  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: mode,
  });
  if (waypoints) {
    params.set('waypoints', waypoints);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'GeoEnlace OSM-GoogleMaps Bridge',
      datum: 'WGS84 (EPSG:4326)',
      locationsCount: readLocations().length,
    });
  });

  // List all saved locations
  app.get('/api/locations', (_req, res) => {
    const locations = readLocations();
    res.json({
      datum: 'WGS84 (EPSG:4326)',
      count: locations.length,
      locations,
    });
  });

  // Create a single location
  app.post('/api/locations', (req, res) => {
    const body = req.body ?? {};
    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Coordenadas inválidas. Se requiere latitud [-90, 90] y longitud [-180, 180].' });
      return;
    }

    const now = new Date().toISOString();
    const validCategories = ['general', 'trabajo', 'ruta', 'logistica', 'turismo'];
    const category = validCategories.includes(body.category) ? body.category : 'general';

    const newLoc: SavedLocation = {
      id: `loc-${crypto.randomUUID().slice(0, 8)}`,
      name: String(body.name || `Punto ${lat.toFixed(4)}, ${lng.toFixed(4)}`).trim().slice(0, 140),
      lat: roundCoord(lat),
      lng: roundCoord(lng),
      zoom: Number.isFinite(Number(body.zoom)) ? Math.max(2, Math.min(19, Math.round(Number(body.zoom)))) : 16,
      address: String(body.address || '').trim().slice(0, 300),
      notes: String(body.notes || '').trim().slice(0, 500),
      category,
      selectedForRoute: body.selectedForRoute !== undefined ? Boolean(body.selectedForRoute) : true,
      createdAt: now,
      updatedAt: now,
    };

    const current = readLocations();
    current.push(newLoc);
    writeLocations(current);

    res.status(201).json({
      location: newLoc,
      googleMapsUrl: buildGooglePinUrl(newLoc.lat, newLoc.lng),
      openStreetMapUrl: buildOsmUrl(newLoc.lat, newLoc.lng, newLoc.zoom),
    });
  });

  // Bulk import locations
  app.post('/api/locations/bulk', (req, res) => {
    const items = Array.isArray(req.body?.locations) ? req.body.locations : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Debes enviar un arreglo de ubicaciones válidas.' });
      return;
    }

    const now = new Date().toISOString();
    const current = readLocations();
    const added: SavedLocation[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const lat = Number(item?.lat);
      const lng = Number(item?.lng);
      if (!isValidCoord(lat, lng)) continue;

      const loc: SavedLocation = {
        id: `loc-${crypto.randomUUID().slice(0, 8)}`,
        name: String(item?.name || `Punto importado ${i + 1}`).trim().slice(0, 140),
        lat: roundCoord(lat),
        lng: roundCoord(lng),
        zoom: 16,
        address: String(item?.address || '').trim().slice(0, 300),
        notes: String(item?.notes || '').trim().slice(0, 500),
        category: 'ruta',
        selectedForRoute: true,
        createdAt: now,
        updatedAt: now,
      };
      current.push(loc);
      added.push(loc);
    }

    if (added.length === 0) {
      res.status(400).json({ error: 'Ninguna coordenada del lote era válida.' });
      return;
    }

    writeLocations(current);
    res.status(201).json({ addedCount: added.length, locations: current });
  });

  // Reorder locations (controls route stop order for Google Maps)
  app.put('/api/locations/reorder', (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const current = readLocations();
    const byId = new Map(current.map((loc) => [loc.id, loc]));
    const reordered: SavedLocation[] = [];

    for (const id of ids) {
      const found = byId.get(id);
      if (found) {
        reordered.push(found);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      reordered.push(leftover);
    }

    writeLocations(reordered);
    res.json({ locations: reordered });
  });

  // Update a saved location (name, notes, dragged coordinates, route selection)
  app.patch('/api/locations/:id', (req, res) => {
    const { id } = req.params;
    const current = readLocations();
    const index = current.findIndex((loc) => loc.id === id);

    if (index === -1) {
      res.status(404).json({ error: 'Ubicación no encontrada.' });
      return;
    }

    const existing = current[index];
    const body = req.body ?? {};
    const nextLat = body.lat !== undefined ? Number(body.lat) : existing.lat;
    const nextLng = body.lng !== undefined ? Number(body.lng) : existing.lng;

    if (!isValidCoord(nextLat, nextLng)) {
      res.status(400).json({ error: 'Coordenadas inválidas.' });
      return;
    }

    const validCategories = ['general', 'trabajo', 'ruta', 'logistica', 'turismo'];
    const updated: SavedLocation = {
      ...existing,
      name: body.name !== undefined ? String(body.name).trim().slice(0, 140) || existing.name : existing.name,
      lat: roundCoord(nextLat),
      lng: roundCoord(nextLng),
      zoom: body.zoom !== undefined && Number.isFinite(Number(body.zoom))
        ? Math.max(2, Math.min(19, Math.round(Number(body.zoom))))
        : existing.zoom,
      address: body.address !== undefined ? String(body.address).trim().slice(0, 300) : existing.address,
      notes: body.notes !== undefined ? String(body.notes).trim().slice(0, 500) : existing.notes,
      category: body.category !== undefined && validCategories.includes(body.category)
        ? body.category
        : existing.category,
      selectedForRoute: body.selectedForRoute !== undefined
        ? Boolean(body.selectedForRoute)
        : existing.selectedForRoute,
      updatedAt: new Date().toISOString(),
    };

    current[index] = updated;
    writeLocations(current);
    res.json({ location: updated });
  });

  // Delete single location
  app.delete('/api/locations/:id', (req, res) => {
    const { id } = req.params;
    const current = readLocations();
    const filtered = current.filter((loc) => loc.id !== id);
    if (filtered.length === current.length) {
      res.status(404).json({ error: 'Ubicación no encontrada.' });
      return;
    }
    writeLocations(filtered);
    res.json({ deletedId: id, locations: filtered });
  });

  // Delete all locations
  app.delete('/api/locations', (_req, res) => {
    writeLocations([]);
    res.json({ locations: [] });
  });

  // Bridge endpoint: returns exact connected Google Maps & OSM links for saved locations
  app.get('/api/bridge/google-maps', (req, res) => {
    const mode = String(req.query.mode || 'driving');
    const selectedOnly = req.query.selectedOnly !== 'false';
    const all = readLocations();
    const target = selectedOnly ? all.filter((l) => l.selectedForRoute) : all;

    res.json({
      datum: 'WGS84 (EPSG:4326)',
      coordinateOrder: 'lat,lng',
      totalLocations: all.length,
      connectedCount: target.length,
      routeUrl: buildGoogleRouteUrl(target, mode),
      points: target.map((loc, idx) => ({
        order: idx + 1,
        id: loc.id,
        name: loc.name,
        lat: loc.lat,
        lng: loc.lng,
        googleMapsPinUrl: buildGooglePinUrl(loc.lat, loc.lng),
        googleMapsDirectionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${loc.lat.toFixed(6)},${loc.lng.toFixed(6)}&travelmode=${mode}`,
        googleMapsStreetViewUrl: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${loc.lat.toFixed(6)},${loc.lng.toFixed(6)}`,
        openStreetMapUrl: buildOsmUrl(loc.lat, loc.lng, loc.zoom),
      })),
    });
  });

  // Export KML (native format for Google My Maps & Google Earth)
  app.get('/api/export/kml', (req, res) => {
    const selectedOnly = req.query.selectedOnly === 'true';
    const all = readLocations();
    const list = selectedOnly ? all.filter((l) => l.selectedForRoute) : all;

    const placemarks = list
      .map(
        (loc, i) => `    <Placemark>
      <name>${escapeXml(loc.name)}</name>
      <description>${escapeXml(
        [
          loc.address ? `Dirección: ${loc.address}` : '',
          loc.notes ? `Notas: ${loc.notes}` : '',
          `Coordenadas WGS84: ${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}`,
          `Parada #${i + 1}`,
        ]
          .filter(Boolean)
          .join('\n')
      )}</description>
      <Point>
        <coordinates>${loc.lng.toFixed(6)},${loc.lat.toFixed(6)},0</coordinates>
      </Point>
    </Placemark>`
      )
      .join('\n');

    const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>GeoEnlace — Ubicaciones OpenStreetMap</name>
    <description>Coordenadas WGS84 listas para importar en Google My Maps (mymaps.google.com)</description>
${placemarks}
  </Document>
</kml>`;

    res.setHeader('Content-Type', 'application/vnd.google-earth.kml+xml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ubicaciones-google-maps.kml"');
    res.send(kml);
  });

  // Export GPX 1.1
  app.get('/api/export/gpx', (req, res) => {
    const selectedOnly = req.query.selectedOnly === 'true';
    const all = readLocations();
    const list = selectedOnly ? all.filter((l) => l.selectedForRoute) : all;

    const waypoints = list
      .map(
        (loc) => `  <wpt lat="${loc.lat.toFixed(6)}" lon="${loc.lng.toFixed(6)}">
    <name>${escapeXml(loc.name)}</name>
    <desc>${escapeXml(loc.notes || loc.address || '')}</desc>
  </wpt>`
      )
      .join('\n');

    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GeoEnlace" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>Ubicaciones OpenStreetMap WGS84</name>
  </metadata>
${waypoints}
</gpx>`;

    res.setHeader('Content-Type', 'application/gpx+xml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ubicaciones-osm.gpx"');
    res.send(gpx);
  });

  // Export GeoJSON
  app.get('/api/export/geojson', (req, res) => {
    const selectedOnly = req.query.selectedOnly === 'true';
    const all = readLocations();
    const list = selectedOnly ? all.filter((l) => l.selectedForRoute) : all;

    const featureCollection = {
      type: 'FeatureCollection',
      features: list.map((loc, idx) => ({
        type: 'Feature',
        properties: {
          order: idx + 1,
          id: loc.id,
          name: loc.name,
          address: loc.address,
          notes: loc.notes,
          category: loc.category,
          googleMapsUrl: buildGooglePinUrl(loc.lat, loc.lng),
          openStreetMapUrl: buildOsmUrl(loc.lat, loc.lng, loc.zoom),
        },
        geometry: {
          type: 'Point',
          coordinates: [loc.lng, loc.lat],
        },
      })),
    };

    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ubicaciones-osm.geojson"');
    res.send(JSON.stringify(featureCollection, null, 2));
  });

  // Export CSV (ready for Google My Maps CSV import)
  app.get('/api/export/csv', (req, res) => {
    const selectedOnly = req.query.selectedOnly === 'true';
    const all = readLocations();
    const list = selectedOnly ? all.filter((l) => l.selectedForRoute) : all;

    const csvEscape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const header = 'Nombre,Latitud,Longitud,Direccion,Categoria,Notas,URL_Google_Maps,URL_OpenStreetMap';
    const rows = list.map((loc) =>
      [
        csvEscape(loc.name),
        loc.lat.toFixed(6),
        loc.lng.toFixed(6),
        csvEscape(loc.address),
        csvEscape(loc.category),
        csvEscape(loc.notes),
        csvEscape(buildGooglePinUrl(loc.lat, loc.lng)),
        csvEscape(buildOsmUrl(loc.lat, loc.lng, loc.zoom)),
      ].join(',')
    );

    const csv = '\uFEFF' + [header, ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ubicaciones-google-maps.csv"');
    res.send(csv);
  });

  // Proxy Nominatim Forward Geocoding (OSM)
  app.get('/api/geocode/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.status(400).json({ error: 'Parámetro q requerido.' });
      return;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&q=${encodeURIComponent(q)}`;
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'GeoEnlace-WebService/1.0 (OpenStreetMap-GoogleMaps-Bridge)',
          'Accept-Language': 'es,en;q=0.8',
        },
      });
      if (!response.ok) {
        res.status(502).json({ error: 'Error consultando OpenStreetMap Nominatim.' });
        return;
      }
      const data = (await response.json()) as Array<{
        display_name: string;
        lat: string;
        lon: string;
        type: string;
        osm_id?: number;
      }>;
      res.json({
        results: data.map((item) => ({
          displayName: item.display_name,
          lat: Number(Number(item.lat).toFixed(6)),
          lng: Number(Number(item.lon).toFixed(6)),
          type: item.type || 'place',
          osmId: item.osm_id ? String(item.osm_id) : undefined,
        })),
      });
    } catch {
      res.status(502).json({ error: 'No se pudo conectar con Nominatim.' });
    }
  });

  // Proxy Nominatim Reverse Geocoding (OSM)
  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Coordenadas inválidas.' });
      return;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&zoom=18&addressdetails=1`;
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'GeoEnlace-WebService/1.0 (OpenStreetMap-GoogleMaps-Bridge)',
          'Accept-Language': 'es,en;q=0.8',
        },
      });
      if (!response.ok) {
        res.json({ displayName: `${lat.toFixed(6)}, ${lng.toFixed(6)}` });
        return;
      }
      const data = (await response.json()) as { display_name?: string };
      res.json({
        displayName: data.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      });
    } catch {
      res.json({ displayName: `${lat.toFixed(6)}, ${lng.toFixed(6)}` });
    }
  });

  // Serve Vite middleware in dev, or built static files in prod
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GeoEnlace servidor ejecutándose en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error iniciando servidor:', err);
  process.exit(1);
});
