/// <reference types="google.maps" />
import { useEffect, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin } from 'lucide-react';
import type { SavedLocation } from '../types';
import { buildGoogleMapsPinUrl, formatCoord } from '../lib/geo';

interface GoogleMapsPreviewProps {
  locations: SavedLocation[];
  activeLocationId?: string | null;
  focusTarget?: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  heightClassName?: string;
}

const DEFAULT_CENTER = { lat: 40.416947, lng: -3.703528 };

function getMapsApiKey(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  return env.VITE_GOOGLE_MAPS_API_KEY || env.GOOGLE_MAPS_API_KEY || '';
}

function RoutePolylineAndBounds({
  locations,
  focusTarget,
}: {
  locations: SavedLocation[];
  focusTarget?: { lat: number; lng: number; zoom?: number; nonce: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const selected = locations.filter((l) => l.selectedForRoute);
    if (selected.length < 2) return;

    const path = selected.map((l) => ({ lat: l.lat, lng: l.lng }));
    const polyline = new google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor: '#1D4ED8',
      strokeOpacity: 0.85,
      strokeWeight: 3.5,
      map,
    });

    return () => {
      polyline.setMap(null);
    };
  }, [map, locations]);

  useEffect(() => {
    if (!map || locations.length === 0) return;
    if (focusTarget) {
      map.panTo({ lat: focusTarget.lat, lng: focusTarget.lng });
      if (focusTarget.zoom) {
        map.setZoom(focusTarget.zoom);
      }
      return;
    }

    if (locations.length === 1) {
      map.setCenter({ lat: locations[0].lat, lng: locations[0].lng });
      map.setZoom(15);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    locations.forEach((loc) => bounds.extend({ lat: loc.lat, lng: loc.lng }));
    map.fitBounds(bounds, 56);
  }, [map, locations, focusTarget]);

  return null;
}

function LocationAdvancedMarker({
  location,
  orderNumber,
  isActive,
}: {
  location: SavedLocation;
  orderNumber: number | null;
  isActive: boolean;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: location.lat, lng: location.lng }}
        title={location.name}
        onClick={() => setOpen((v) => !v)}
      >
        <Pin
          background={isActive ? '#0F172A' : orderNumber !== null ? '#1D4ED8' : '#475569'}
          borderColor="#FFFFFF"
          glyphColor="#FFFFFF"
          glyphText={orderNumber !== null ? String(orderNumber) : undefined}
        />
      </AdvancedMarker>

      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)} maxWidth={260}>
          <div className="p-1 text-slate-900">
            <div className="font-semibold text-xs text-slate-900">
              {orderNumber !== null ? `#${orderNumber} · ` : ''}
              {location.name}
            </div>
            {location.address && (
              <div className="text-[11px] text-slate-600 mt-1 leading-snug">
                {location.address}
              </div>
            )}
            <div className="font-mono text-[11px] text-slate-800 bg-slate-100 px-2 py-1 rounded mt-1.5">
              {formatCoord(location.lat, 6)}, {formatCoord(location.lng, 6)}
            </div>
            <a
              href={buildGoogleMapsPinUrl(location.lat, location.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
            >
              <span>Abrir en Google Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function GoogleMapsInner({
  locations,
  activeLocationId,
  focusTarget,
  heightClassName,
}: GoogleMapsPreviewProps) {
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [status]);

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        className={`${heightClassName || 'h-[440px]'} w-full rounded-lg border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="w-6 h-6 text-slate-400 mb-2" />
        <p className="text-sm font-medium text-slate-800">
          No se pudo cargar la vista integrada de Google Maps
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-md">
          Verifica la cuota o configuración de tu API Key en AI Studio, o usa los enlaces directos de Google Maps en la tabla.
        </p>
      </div>
    );
  }

  const routeOrderById: Record<string, number> = {};
  let counter = 0;
  for (const loc of locations) {
    if (loc.selectedForRoute) {
      counter += 1;
      routeOrderById[loc.id] = counter;
    }
  }

  const initialCenter =
    locations.length > 0 ? { lat: locations[0].lat, lng: locations[0].lng } : DEFAULT_CENTER;

  return (
    <div className={`${heightClassName || 'h-[440px]'} w-full rounded-lg overflow-hidden border border-slate-200`}>
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={initialCenter}
        defaultZoom={14}
        gestureHandling="greedy"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        <RoutePolylineAndBounds locations={locations} focusTarget={focusTarget} />
        {locations.map((loc) => (
          <LocationAdvancedMarker
            key={loc.id}
            location={loc}
            orderNumber={routeOrderById[loc.id] ?? null}
            isActive={loc.id === activeLocationId}
          />
        ))}
      </GoogleMap>
    </div>
  );
}

export function GoogleMapsPreview(props: GoogleMapsPreviewProps) {
  const apiKey = getMapsApiKey();

  if (!apiKey) {
    return (
      <div
        className={`${props.heightClassName || 'h-[440px]'} w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="w-6 h-6 text-slate-400 mb-2" />
        <p className="text-sm font-medium text-slate-800">
          Vista previa integrada de Google Maps pendiente de clave activa
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-md">
          La variable <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> se inyecta automáticamente tras reiniciar o activar la API Key en el panel de Google Maps.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} libraries={['marker']} language="es">
      <GoogleMapsInner {...props} />
    </APIProvider>
  );
}
