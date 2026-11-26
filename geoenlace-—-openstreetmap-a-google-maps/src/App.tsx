import { useCallback, useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type {
  DraftPin,
  LocationCategory,
  MapLayerId,
  SavedLocation,
  TravelMode,
} from './types';
import { buildGoogleMapsRouteUrl, formatCoord } from './lib/geo';
import { OsmMapCanvas } from './components/OsmMapCanvas';
import { GoogleMapsPreview } from './components/GoogleMapsPreview';
import { LocationSidebar } from './components/LocationSidebar';
import { BridgePanel } from './components/BridgePanel';
import { ImportExportPanel } from './components/ImportExportPanel';
import { ApiServicePanel } from './components/ApiServicePanel';

type ActiveView = 'map' | 'bridge' | 'import-export' | 'api';

export default function App() {
  const [view, setView] = useState<ActiveView>('map');
  const [locations, setLocations] = useState<SavedLocation[]>([]);
  const [isLoadingLocations, setIsLoadingLocations] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [activeLocationId, setActiveLocationId] = useState<string | null>(null);
  const [draftPin, setDraftPin] = useState<DraftPin | null>(null);
  const [layerId, setLayerId] = useState<MapLayerId>('osm-standard');
  const [travelMode, setTravelMode] = useState<TravelMode>('driving');
  const [isLocatingUser, setIsLocatingUser] = useState(false);
  const [showDualGoogleMap, setShowDualGoogleMap] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const fetchLocations = useCallback(async () => {
    setIsLoadingLocations(true);
    try {
      const res = await fetch('/api/locations');
      if (!res.ok) throw new Error('Error cargando ubicaciones');
      const data = (await res.json()) as { locations: SavedLocation[] };
      setLocations(data.locations || []);
      setErrorBanner(null);
    } catch {
      setErrorBanner('No se pudo conectar con el servicio web de ubicaciones.');
    } finally {
      setIsLoadingLocations(false);
    }
  }, []);

  useEffect(() => {
    fetchLocations();
  }, [fetchLocations]);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const resolveAddress = async (lat: number, lng: number): Promise<string> => {
    try {
      const res = await fetch(
        `/api/geocode/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
      );
      if (!res.ok) return `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`;
      const data = (await res.json()) as { displayName?: string };
      return data.displayName || `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`;
    } catch {
      return `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`;
    }
  };

  const handleMapClick = useCallback(async (lat: number, lng: number, _zoom: number) => {
    setActiveLocationId(null);
    setDraftPin({
      lat,
      lng,
      address: `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`,
      isResolving: true,
    });

    const address = await resolveAddress(lat, lng);
    setDraftPin((curr) => {
      if (!curr || curr.lat !== lat || curr.lng !== lng) return curr;
      return { ...curr, address, isResolving: false };
    });
  }, []);

  const handleSearchSelect = useCallback(async (lat: number, lng: number, label: string) => {
    setView('map');
    setActiveLocationId(null);
    setFocusTarget({ lat, lng, zoom: 16, nonce: Date.now() });
    setDraftPin({
      lat,
      lng,
      address: label,
      isResolving: label === `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`,
    });

    if (label === `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`) {
      const resolved = await resolveAddress(lat, lng);
      setDraftPin((curr) => {
        if (!curr || curr.lat !== lat || curr.lng !== lng) return curr;
        return { ...curr, address: resolved, isResolving: false };
      });
    }
  }, []);

  const handleSaveDraft = async (payload: {
    name: string;
    lat: number;
    lng: number;
    address: string;
    notes: string;
    category: LocationCategory;
  }) => {
    try {
      const res = await fetch('/api/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, selectedForRoute: true }),
      });
      if (!res.ok) throw new Error('Error guardando ubicación');
      const data = (await res.json()) as { location: SavedLocation };
      setLocations((prev) => [...prev, data.location]);
      setActiveLocationId(data.location.id);
      setDraftPin(null);
      showToast(`Ubicación "${data.location.name}" guardada y conectada a Google Maps.`);
    } catch {
      setErrorBanner('No se pudo guardar la ubicación en el servidor.');
    }
  };

  const handleSelectLocation = (loc: SavedLocation) => {
    setActiveLocationId(loc.id);
    setFocusTarget({ lat: loc.lat, lng: loc.lng, zoom: Math.max(loc.zoom, 16), nonce: Date.now() });
  };

  const handleMoveLocation = async (id: string, lat: number, lng: number) => {
    const newAddress = await resolveAddress(lat, lng);
    setLocations((prev) =>
      prev.map((loc) =>
        loc.id === id ? { ...loc, lat, lng, address: newAddress } : loc
      )
    );

    try {
      const res = await fetch(`/api/locations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng, address: newAddress }),
      });
      if (!res.ok) throw new Error('Error actualizando');
      const data = (await res.json()) as { location: SavedLocation };
      setLocations((prev) => prev.map((l) => (l.id === id ? data.location : l)));
      showToast(`Coordenadas actualizadas: ${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`);
    } catch {
      setErrorBanner('No se pudieron guardar las nuevas coordenadas arrastradas.');
    }
  };

  const handleUpdateLocation = async (
    id: string,
    patch: Partial<Pick<SavedLocation, 'name' | 'lat' | 'lng' | 'notes' | 'category'>>
  ) => {
    try {
      const res = await fetch(`/api/locations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Error actualizando ubicación');
      const data = (await res.json()) as { location: SavedLocation };
      setLocations((prev) => prev.map((l) => (l.id === id ? data.location : l)));
      if (patch.lat !== undefined && patch.lng !== undefined) {
        setFocusTarget({ lat: patch.lat, lng: patch.lng, nonce: Date.now() });
      }
      showToast('Ubicación actualizada.');
    } catch {
      setErrorBanner('Error al actualizar la ubicación.');
    }
  };

  const handleToggleRouteSelection = async (id: string, selected: boolean) => {
    setLocations((prev) =>
      prev.map((l) => (l.id === id ? { ...l, selectedForRoute: selected } : l))
    );
    try {
      await fetch(`/api/locations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedForRoute: selected }),
      });
    } catch {
      fetchLocations();
    }
  };

  const handleToggleAllRoute = async (selected: boolean) => {
    const ids = locations.map((l) => l.id);
    setLocations((prev) => prev.map((l) => ({ ...l, selectedForRoute: selected })));
    await Promise.all(
      ids.map((id) =>
        fetch(`/api/locations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ selectedForRoute: selected }),
        })
      )
    );
  };

  const handleReorder = async (id: string, direction: 'up' | 'down') => {
    const idx = locations.findIndex((l) => l.id === id);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= locations.length) return;

    const copy = [...locations];
    const [moved] = copy.splice(idx, 1);
    copy.splice(swapIdx, 0, moved);
    setLocations(copy);

    try {
      await fetch('/api/locations/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: copy.map((l) => l.id) }),
      });
    } catch {
      fetchLocations();
    }
  };

  const handleDeleteLocation = async (id: string) => {
    setLocations((prev) => prev.filter((l) => l.id !== id));
    if (activeLocationId === id) setActiveLocationId(null);
    try {
      await fetch(`/api/locations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showToast('Ubicación eliminada.');
    } catch {
      fetchLocations();
    }
  };

  const handleBulkImport = async (
    items: Array<{ name: string; lat: number; lng: number; notes: string }>
  ) => {
    const res = await fetch('/api/locations/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locations: items }),
    });
    if (!res.ok) throw new Error('Error importando');
    const data = (await res.json()) as { locations: SavedLocation[] };
    setLocations(data.locations);
    if (items[0]) {
      setFocusTarget({ lat: items[0].lat, lng: items[0].lng, zoom: 14, nonce: Date.now() });
    }
  };

  const handleClearAll = async () => {
    await fetch('/api/locations', { method: 'DELETE' });
    setLocations([]);
    setActiveLocationId(null);
    showToast('Todas las ubicaciones han sido eliminadas.');
  };

  const handleLocateUser = () => {
    if (!('geolocation' in navigator)) {
      setErrorBanner('Tu navegador no soporta geolocalización GPS.');
      return;
    }
    setIsLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setFocusTarget({ lat, lng, zoom: 16, nonce: Date.now() });
        setDraftPin({
          lat,
          lng,
          address: `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`,
          isResolving: true,
        });
        const addr = await resolveAddress(lat, lng);
        setDraftPin((curr) =>
          curr && curr.lat === lat && curr.lng === lng
            ? { ...curr, address: addr, isResolving: false }
            : curr
        );
        setIsLocatingUser(false);
      },
      () => {
        setIsLocatingUser(false);
        setErrorBanner('No se pudo obtener tu ubicación GPS. Verifica los permisos del navegador.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const selectedRouteLocations = locations.filter((l) => l.selectedForRoute);
  const primaryGoogleMapsUrl = buildGoogleMapsRouteUrl(
    selectedRouteLocations.length > 0 ? selectedRouteLocations : locations,
    travelMode,
    false
  );

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="h-16 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0 z-30">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setView('map')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          GeoEnlace
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {(
            [
              { id: 'map', label: 'Mapa y Puntos' },
              { id: 'bridge', label: 'Puente Google Maps' },
              { id: 'import-export', label: 'Importar y Exportar' },
              { id: 'api', label: 'API Servicio Web' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                view === item.id
                  ? 'text-slate-900 border-blue-700 font-semibold'
                  : 'border-transparent hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {primaryGoogleMapsUrl ? (
            <a
              href={primaryGoogleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir en Google Maps</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setView('map')}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Marcar ubicación
            </button>
          )}
        </div>
      </header>

      {/* Mobile Navigation Strip (only on < md) */}
      <div className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-2 overflow-x-auto shrink-0">
        {(
          [
            { id: 'map', label: 'Mapa' },
            { id: 'bridge', label: 'Google Maps' },
            { id: 'import-export', label: 'Importar / KML' },
            { id: 'api', label: 'API' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              view === item.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Inline Feedback Banners */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {errorBanner && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-2 flex items-center justify-between gap-4 text-xs text-red-800 shrink-0">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="font-semibold underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2 flex items-center justify-between gap-4 text-xs text-emerald-900 shrink-0">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="font-semibold underline cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {/* Main Content Area */}
      {view === 'map' && (
        <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {isLoadingLocations && locations.length === 0 ? (
            <div className="w-full lg:w-[420px] p-6 bg-white border-r border-slate-200 space-y-4">
              <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : (
            <LocationSidebar
              locations={locations}
              activeLocationId={activeLocationId}
              draftPin={draftPin}
              travelMode={travelMode}
              onTravelModeChange={setTravelMode}
              onSearchSelect={handleSearchSelect}
              onClearDraft={() => setDraftPin(null)}
              onSaveDraft={handleSaveDraft}
              onSelectLocation={handleSelectLocation}
              onToggleRouteSelection={handleToggleRouteSelection}
              onReorder={handleReorder}
              onUpdateLocation={handleUpdateLocation}
              onDeleteLocation={handleDeleteLocation}
              onToggleAllRoute={handleToggleAllRoute}
              onOpenBridgeView={() => setView('bridge')}
            />
          )}

          <div className="flex-1 min-h-[380px] h-full flex flex-col">
            <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-900">Motor activo:</span> OpenStreetMap (WGS84)
                {showDualGoogleMap && ' + Vista espejo Google Maps'}
              </div>
              <button
                type="button"
                onClick={() => setShowDualGoogleMap((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showDualGoogleMap
                    ? 'bg-blue-700 text-white border-blue-800 hover:bg-blue-800'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {showDualGoogleMap ? 'Solo OpenStreetMap' : 'Comparar con Google Maps en vivo'}
              </button>
            </div>

            <div className={`flex-1 min-h-0 grid ${showDualGoogleMap ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'}`}>
              <div className="min-h-[340px] h-full">
                <OsmMapCanvas
                  locations={locations}
                  draftPin={draftPin}
                  activeLocationId={activeLocationId}
                  focusTarget={focusTarget}
                  layerId={layerId}
                  onLayerChange={setLayerId}
                  onMapClick={handleMapClick}
                  onSelectLocation={(id) => setActiveLocationId(id)}
                  onMoveLocation={handleMoveLocation}
                  onLocateUser={handleLocateUser}
                  isLocatingUser={isLocatingUser}
                />
              </div>

              {showDualGoogleMap && (
                <div className="min-h-[340px] h-full border-t xl:border-t-0 xl:border-l border-slate-200 p-2 bg-slate-100">
                  <GoogleMapsPreview
                    locations={locations}
                    activeLocationId={activeLocationId}
                    focusTarget={focusTarget}
                    heightClassName="h-full min-h-[320px]"
                  />
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      {view === 'bridge' && (
        <BridgePanel
          locations={locations}
          travelMode={travelMode}
          onTravelModeChange={setTravelMode}
          onToggleRouteSelection={handleToggleRouteSelection}
          onJumpToMap={(loc) => {
            setView('map');
            setActiveLocationId(loc.id);
            setFocusTarget({ lat: loc.lat, lng: loc.lng, zoom: 16, nonce: Date.now() });
          }}
        />
      )}

      {view === 'import-export' && (
        <ImportExportPanel
          locations={locations}
          onBulkImport={handleBulkImport}
          onClearAll={handleClearAll}
          onGoToMap={() => setView('map')}
        />
      )}

      {view === 'api' && <ApiServicePanel />}
    </div>
  );
}
