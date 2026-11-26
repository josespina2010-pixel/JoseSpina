import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Layers,
  LocateFixed,
  Maximize2,
  Route as RouteIcon,
} from 'lucide-react';
import type { DraftPin, MapLayerId, SavedLocation } from '../types';
import {
  buildGoogleMapsDirectionsToPointUrl,
  buildGoogleMapsPinUrl,
  formatCoord,
  latLngToOsmTile,
  totalRouteDistanceKm,
} from '../lib/geo';

interface OsmMapCanvasProps {
  locations: SavedLocation[];
  draftPin: DraftPin | null;
  activeLocationId: string | null;
  focusTarget: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  layerId: MapLayerId;
  onLayerChange: (layer: MapLayerId) => void;
  onMapClick: (lat: number, lng: number, zoom: number) => void;
  onSelectLocation: (id: string) => void;
  onMoveLocation: (id: string, lat: number, lng: number) => void;
  onLocateUser: () => void;
  isLocatingUser: boolean;
}

const TILE_LAYERS: Record<
  MapLayerId,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  'osm-standard': {
    label: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  },
  'osm-topo': {
    label: 'Topográfico',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap, SRTM | OpenTopoMap',
    maxZoom: 17,
  },
  'carto-light': {
    label: 'Claro Minimal',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  },
  'carto-dark': {
    label: 'Oscuro Nocturno',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createSavedMarkerIcon(orderNumber: number | null, isActive: boolean): L.DivIcon {
  const isRoute = orderNumber !== null;
  const bg = isActive ? '#0F172A' : isRoute ? '#1D4ED8' : '#475569';
  const ring = isActive ? '0 0 0 4px rgba(29,78,216,0.28)' : '0 2px 6px rgba(15,23,42,0.3)';
  const label = isRoute ? String(orderNumber) : '•';

  return L.divIcon({
    className: 'geoenlace-marker',
    iconSize: [30, 36],
    iconAnchor: [15, 36],
    popupAnchor: [0, -34],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;cursor:grab;">
        <div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:#ffffff;border:2px solid #ffffff;box-shadow:${ring};display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:600;line-height:1;">
          ${label}
        </div>
        <div style="width:2px;height:8px;background:${bg};margin-top:-1px;border-radius:1px;"></div>
      </div>
    `,
  });
}

function createDraftMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'geoenlace-draft-marker',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
    html: `
      <div style="width:32px;height:32px;border-radius:9999px;background:rgba(217,119,6,0.16);border:2px solid #D97706;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(15,23,42,0.2);">
        <div style="width:10px;height:10px;border-radius:9999px;background:#D97706;border:2px solid #ffffff;"></div>
      </div>
    `,
  });
}

export function OsmMapCanvas({
  locations,
  draftPin,
  activeLocationId,
  focusTarget,
  layerId,
  onLayerChange,
  onMapClick,
  onSelectLocation,
  onMoveLocation,
  onLocateUser,
  isLocatingUser,
}: OsmMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const polylineLayerRef = useRef<L.LayerGroup | null>(null);
  const draftMarkerRef = useRef<L.Marker | null>(null);
  const initialFitDoneRef = useRef(false);

  const onMapClickRef = useRef(onMapClick);
  const onSelectLocationRef = useRef(onSelectLocation);
  const onMoveLocationRef = useRef(onMoveLocation);
  onMapClickRef.current = onMapClick;
  onSelectLocationRef.current = onSelectLocation;
  onMoveLocationRef.current = onMoveLocation;

  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number; zoom: number }>({
    lat: 40.416947,
    lng: -3.703528,
    zoom: 15,
  });
  const [showRouteLine, setShowRouteLine] = useState(true);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [40.416947, -3.703528],
      zoom: 15,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);

    const markersGroup = L.layerGroup().addTo(map);
    const polylineGroup = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6)),
        map.getZoom()
      );
    });

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: e.latlng.lat,
        lng: e.latlng.lng,
        zoom: map.getZoom(),
      });
    });

    map.on('zoomend', () => {
      const center = map.getCenter();
      setCursorCoords((prev) => ({
        ...prev,
        lat: prev.lat || center.lat,
        lng: prev.lng || center.lng,
        zoom: map.getZoom(),
      }));
    });

    mapRef.current = map;
    markersLayerRef.current = markersGroup;
    polylineLayerRef.current = polylineGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      polylineLayerRef.current = null;
      draftMarkerRef.current = null;
    };
  }, []);

  // Switch tile layer when layerId changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_LAYERS[layerId];
    const nextTile = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    tileLayerRef.current = nextTile;
  }, [layerId]);

  // Sync saved markers & connected polyline
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    const polylineGroup = polylineLayerRef.current;
    if (!map || !markersGroup || !polylineGroup) return;

    markersGroup.clearLayers();
    polylineGroup.clearLayers();

    const routeStops = locations.filter((l) => l.selectedForRoute);
    const routeOrderById = new Map<string, number>();
    routeStops.forEach((loc, idx) => routeOrderById.set(loc.id, idx + 1));

    if (showRouteLine && routeStops.length >= 2) {
      const latLngs = routeStops.map((s) => [s.lat, s.lng] as [number, number]);
      L.polyline(latLngs, {
        color: '#1D4ED8',
        weight: 3.5,
        opacity: 0.85,
        dashArray: '8 6',
      }).addTo(polylineGroup);
    }

    locations.forEach((loc) => {
      const orderNum = routeOrderById.get(loc.id) ?? null;
      const marker = L.marker([loc.lat, loc.lng], {
        draggable: true,
        icon: createSavedMarkerIcon(orderNum, loc.id === activeLocationId),
      });

      const gmapsPin = buildGoogleMapsPinUrl(loc.lat, loc.lng);
      const gmapsDir = buildGoogleMapsDirectionsToPointUrl(loc.lat, loc.lng);
      const popupHtml = `
        <div style="padding:12px 14px;font-family:'DM Sans',sans-serif;color:#0F172A;">
          <div style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:700;font-size:14px;margin-bottom:4px;">
            ${orderNum !== null ? `#${orderNum} · ` : ''}${escapeHtml(loc.name)}
          </div>
          ${
            loc.address
              ? `<div style="font-size:12px;color:#475569;margin-bottom:6px;line-height:1.35;">${escapeHtml(loc.address)}</div>`
              : ''
          }
          <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:#1E293B;background:#F1F5F9;padding:4px 8px;border-radius:6px;margin-bottom:10px;">
            ${formatCoord(loc.lat, 6)}, ${formatCoord(loc.lng, 6)}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <a href="${gmapsPin}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px;background:#1D4ED8;color:#ffffff;text-decoration:none;font-size:12px;font-weight:600;padding:6px 10px;border-radius:6px;">
              Abrir en Google Maps
            </a>
            <a href="${gmapsDir}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px;background:#F1F5F9;color:#0F172A;border:1px solid #CBD5E1;text-decoration:none;font-size:12px;font-weight:500;padding:6px 10px;border-radius:6px;">
              Cómo llegar
            </a>
          </div>
          <div style="font-size:11px;color:#64748B;margin-top:8px;">
            Arrastra este pin para ajustar coordenadas en OSM
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);

      marker.on('click', () => {
        onSelectLocationRef.current(loc.id);
      });

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onMoveLocationRef.current(
          loc.id,
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6))
        );
      });

      marker.addTo(markersGroup);
    });

    if (!initialFitDoneRef.current && locations.length > 0) {
      initialFitDoneRef.current = true;
      const bounds = L.latLngBounds(locations.map((l) => [l.lat, l.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [64, 64], maxZoom: 16 });
    }
  }, [locations, activeLocationId, showRouteLine]);

  // Sync draft pin marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (draftMarkerRef.current) {
      map.removeLayer(draftMarkerRef.current);
      draftMarkerRef.current = null;
    }

    if (draftPin) {
      const m = L.marker([draftPin.lat, draftPin.lng], {
        icon: createDraftMarkerIcon(),
        interactive: false,
      }).addTo(map);
      draftMarkerRef.current = m;
    }
  }, [draftPin]);

  // Fly to focus target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo([focusTarget.lat, focusTarget.lng], focusTarget.zoom ?? Math.max(map.getZoom(), 15), {
      duration: 0.45,
    });
  }, [focusTarget]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map || locations.length === 0) return;
    const bounds = L.latLngBounds(locations.map((l) => [l.lat, l.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [64, 64], maxZoom: 16 });
  };

  const selectedRoutePoints = locations.filter((l) => l.selectedForRoute);
  const routeDistance = totalRouteDistanceKm(selectedRoutePoints);
  const osmTile = latLngToOsmTile(cursorCoords.lat, cursorCoords.lng, cursorCoords.zoom);

  return (
    <div className="relative w-full h-full min-h-[420px] bg-slate-200 overflow-hidden">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Top-left instruction strip */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 z-[400] flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2 shadow-sm flex items-center gap-2.5 text-xs text-slate-700">
          <Crosshair className="w-4 h-4 text-blue-700 shrink-0" />
          <span>Haz clic en el mapa OpenStreetMap para marcar coordenadas o arrastra un pin guardado</span>
        </div>

        {/* Map Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRouteLine((v) => !v)}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showRouteLine
                ? 'bg-blue-700 text-white border-blue-800 hover:bg-blue-800'
                : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
            title="Mostrar u ocultar línea de ruta conectada"
          >
            <RouteIcon className="w-3.5 h-3.5" />
            <span>Ruta ({selectedRoutePoints.length})</span>
          </button>

          <button
            type="button"
            onClick={handleFitAll}
            disabled={locations.length === 0}
            className="px-3 py-2 rounded-lg bg-white/95 text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-45 text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Ajustar zoom a todas las ubicaciones"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Encuadrar</span>
          </button>

          <button
            type="button"
            onClick={onLocateUser}
            disabled={isLocatingUser}
            className="px-3 py-2 rounded-lg bg-white/95 text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Centrar en mi ubicación GPS actual"
          >
            <LocateFixed className="w-3.5 h-3.5 text-blue-700" />
            <span className="hidden sm:inline">{isLocatingUser ? 'Ubicando...' : 'Mi GPS'}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setLayerMenuOpen((o) => !o)}
              className="px-3 py-2 rounded-lg bg-white/95 text-slate-700 border border-slate-200 hover:bg-slate-50 text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{TILE_LAYERS[layerId].label}</span>
            </button>
            {layerMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-[500]">
                {(Object.keys(TILE_LAYERS) as MapLayerId[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onLayerChange(key);
                      setLayerMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between cursor-pointer ${
                      layerId === key
                        ? 'bg-blue-50 text-blue-800 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{TILE_LAYERS[key].label}</span>
                    {layerId === key && <span className="text-[11px] text-blue-700">Activo</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom-left WGS84 Cursor Readout */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2 shadow-sm flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">WGS84:</span>
          <span className="font-mono tabular-nums font-medium text-slate-900">
            {formatCoord(cursorCoords.lat, 6)}, {formatCoord(cursorCoords.lng, 6)}
          </span>
        </div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="font-mono tabular-nums text-slate-600">
          Z{osmTile.z} / {osmTile.x} / {osmTile.y}
        </div>
        {selectedRoutePoints.length >= 2 && (
          <>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div className="font-mono tabular-nums text-blue-800 font-medium">
              Ruta lineal: {routeDistance.toFixed(2)} km ({selectedRoutePoints.length} paradas)
            </div>
          </>
        )}
      </div>
    </div>
  );
}
