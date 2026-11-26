import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DraftPin,
  GeocodeResult,
  LocationCategory,
  SavedLocation,
  TravelMode,
} from '../types';
import {
  buildGoogleMapsDirectionsToPointUrl,
  buildGoogleMapsPinUrl,
  buildGoogleMapsRouteUrl,
  categoryLabel,
  formatCoord,
  isValidLatLng,
  parseCoordinateInput,
  totalRouteDistanceKm,
} from '../lib/geo';

interface LocationSidebarProps {
  locations: SavedLocation[];
  activeLocationId: string | null;
  draftPin: DraftPin | null;
  travelMode: TravelMode;
  onTravelModeChange: (mode: TravelMode) => void;
  onSearchSelect: (lat: number, lng: number, label: string) => void;
  onClearDraft: () => void;
  onSaveDraft: (payload: {
    name: string;
    lat: number;
    lng: number;
    address: string;
    notes: string;
    category: LocationCategory;
  }) => Promise<void>;
  onSelectLocation: (loc: SavedLocation) => void;
  onToggleRouteSelection: (id: string, selected: boolean) => Promise<void>;
  onReorder: (id: string, direction: 'up' | 'down') => Promise<void>;
  onUpdateLocation: (
    id: string,
    patch: Partial<Pick<SavedLocation, 'name' | 'lat' | 'lng' | 'notes' | 'category'>>
  ) => Promise<void>;
  onDeleteLocation: (id: string) => Promise<void>;
  onToggleAllRoute: (selected: boolean) => Promise<void>;
  onOpenBridgeView: () => void;
}

export function LocationSidebar({
  locations,
  activeLocationId,
  draftPin,
  travelMode,
  onTravelModeChange,
  onSearchSelect,
  onClearDraft,
  onSaveDraft,
  onSelectLocation,
  onToggleRouteSelection,
  onReorder,
  onUpdateLocation,
  onDeleteLocation,
  onToggleAllRoute,
  onOpenBridgeView,
}: LocationSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Draft form state
  const [draftName, setDraftName] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftCategory, setDraftCategory] = useState<LocationCategory>('ruta');
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  // Filter saved locations
  const [filterText, setFilterText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const handleCopyCoords = async (id: string, lat: number, lng: number) => {
    const text = `${formatCoord(lat, 6)}, ${formatCoord(lng, 6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }

    // 1. Check if user pasted raw coordinates or a Google Maps / OSM URL
    const parsed = parseCoordinateInput(q);
    if (parsed) {
      setSearchResults([]);
      onSearchSelect(parsed.lat, parsed.lng, `${formatCoord(parsed.lat, 6)}, ${formatCoord(parsed.lng, 6)}`);
      return;
    }

    // 2. Otherwise query OpenStreetMap Nominatim via our backend proxy
    setIsSearching(true);
    try {
      const res = await fetch(`/api/geocode/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Error buscando lugar');
      const data = (await res.json()) as { results: GeocodeResult[] };
      setSearchResults(data.results || []);
      if (!data.results || data.results.length === 0) {
        setSearchError('No se encontraron lugares. Prueba otra dirección o pega coordenadas (lat, lng).');
      }
    } catch {
      setSearchError('No se pudo consultar OpenStreetMap Nominatim.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSaveDraftSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draftPin) return;
    setIsSavingDraft(true);
    try {
      const fallbackName =
        draftPin.address.split(',')[0]?.trim() ||
        `Punto ${formatCoord(draftPin.lat, 4)}, ${formatCoord(draftPin.lng, 4)}`;
      await onSaveDraft({
        name: draftName.trim() || fallbackName,
        lat: draftPin.lat,
        lng: draftPin.lng,
        address: draftPin.address,
        notes: draftNotes.trim(),
        category: draftCategory,
      });
      setDraftName('');
      setDraftNotes('');
      setDraftCategory('ruta');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const startEditing = (loc: SavedLocation) => {
    setEditingId(loc.id);
    setEditName(loc.name);
    setEditLat(formatCoord(loc.lat, 6));
    setEditLng(formatCoord(loc.lng, 6));
    setEditNotes(loc.notes);
    setEditError(null);
  };

  const saveEdit = async (id: string) => {
    const lat = Number(editLat);
    const lng = Number(editLng);
    if (!isValidLatLng(lat, lng)) {
      setEditError('Coordenadas inválidas. Latitud [-90..90], Longitud [-180..180].');
      return;
    }
    await onUpdateLocation(id, {
      name: editName.trim() || 'Sin nombre',
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      notes: editNotes.trim(),
    });
    setEditingId(null);
    setEditError(null);
  };

  const selectedRouteLocations = locations.filter((l) => l.selectedForRoute);
  const routeOrderMap = new Map<string, number>();
  selectedRouteLocations.forEach((l, i) => routeOrderMap.set(l.id, i + 1));

  const filteredLocations = locations.filter((loc) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return (
      loc.name.toLowerCase().includes(q) ||
      loc.address.toLowerCase().includes(q) ||
      `${loc.lat},${loc.lng}`.includes(q)
    );
  });

  const googleRouteUrl = buildGoogleMapsRouteUrl(selectedRouteLocations, travelMode, false);
  const routeKm = totalRouteDistanceKm(selectedRouteLocations);

  return (
    <aside className="w-full lg:w-[420px] xl:w-[440px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col h-full overflow-hidden">
      {/* Search Box */}
      <div className="p-4 border-b border-slate-200 bg-white">
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar dirección o pegar lat, lng / URL..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSearching ? 'Buscando...' : 'Ubicar'}
          </button>
        </form>
        <p className="mt-1.5 text-[12px] text-slate-500">
          Admite direcciones OSM, coordenadas (<span className="font-mono">40.4169, -3.7035</span>) o enlaces de Google Maps.
        </p>

        {searchError && (
          <p className="mt-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
            {searchError}
          </p>
        )}

        {searchResults.length > 0 && (
          <div className="mt-2 border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto bg-white">
            {searchResults.map((res, idx) => (
              <button
                key={`${res.lat}-${res.lng}-${idx}`}
                type="button"
                onClick={() => {
                  onSearchSelect(res.lat, res.lng, res.displayName);
                  setSearchResults([]);
                }}
                className="w-full text-left px-3 py-2 hover:bg-blue-50/70 transition-colors flex items-start justify-between gap-2 cursor-pointer"
              >
                <span className="text-xs text-slate-800 line-clamp-2">{res.displayName}</span>
                <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {formatCoord(res.lat, 4)}, {formatCoord(res.lng, 4)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Middle: Draft Pin + Saved Locations */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
        {/* Draft Pin Panel when clicking OSM or searching */}
        {draftPin && (
          <div className="p-4 bg-amber-50/60 border-b border-amber-200">
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Punto marcado en OpenStreetMap</h2>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-600">
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatCoord(draftPin.lat, 6)}, {formatCoord(draftPin.lng, 6)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>WGS84</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClearDraft}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-md hover:bg-amber-100/70 cursor-pointer"
                aria-label="Descartar punto marcado"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 mb-3 leading-relaxed">
              {draftPin.isResolving ? 'Consultando dirección en OpenStreetMap...' : draftPin.address}
            </p>

            <form onSubmit={handleSaveDraftSubmit} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Nombre (ej. Depósito Norte)"
                  className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
                <select
                  value={draftCategory}
                  onChange={(e) => setDraftCategory(e.target.value as LocationCategory)}
                  className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  <option value="ruta">Ruta</option>
                  <option value="general">General</option>
                  <option value="trabajo">Trabajo</option>
                  <option value="logistica">Logística</option>
                  <option value="turismo">Interés</option>
                </select>
              </div>
              <input
                type="text"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Notas opcionales..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="submit"
                  disabled={isSavingDraft}
                  className="flex-1 px-3.5 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isSavingDraft ? 'Guardando...' : 'Guardar ubicación'}</span>
                </button>
                <a
                  href={buildGoogleMapsPinUrl(draftPin.lat, draftPin.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 bg-white border border-slate-300 text-slate-800 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-blue-700" />
                  <span>Ver en Google Maps</span>
                </a>
              </div>
            </form>
          </div>
        )}

        {/* Saved Locations Header & Filter */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Ubicaciones guardadas ({locations.length})
              </h2>
              <p className="text-xs text-slate-500">
                Marca paradas y ordénalas para pasarlas conectadas a Google Maps.
              </p>
            </div>
            {locations.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onToggleAllRoute(selectedRouteLocations.length !== locations.length)
                }
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {selectedRouteLocations.length === locations.length
                  ? 'Desmarcar todas'
                  : 'Marcar todas'}
              </button>
            )}
          </div>

          {locations.length > 3 && (
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar ubicaciones guardadas..."
              className="w-full mb-3 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600"
            />
          )}

          {locations.length === 0 ? (
            <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/70">
              <MapPin className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">Sin ubicaciones guardadas</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                Haz clic en cualquier punto del mapa OpenStreetMap o usa el buscador superior para guardar tus coordenadas.
              </p>
            </div>
          ) : filteredLocations.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Ninguna ubicación coincide con "{filterText}".
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredLocations.map((loc) => {
                const orderNum = routeOrderMap.get(loc.id) ?? null;
                const isActive = loc.id === activeLocationId;
                const isEditing = editingId === loc.id;
                const realIdx = locations.findIndex((x) => x.id === loc.id);

                return (
                  <div
                    key={loc.id}
                    className={`rounded-lg border transition-colors ${
                      isActive
                        ? 'border-blue-600 bg-blue-50/35'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div className="p-3 space-y-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md text-slate-900"
                          placeholder="Nombre"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editLat}
                            onChange={(e) => setEditLat(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md text-slate-900"
                            placeholder="Latitud"
                          />
                          <input
                            type="text"
                            value={editLng}
                            onChange={(e) => setEditLng(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md text-slate-900"
                            placeholder="Longitud"
                          />
                        </div>
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md text-slate-900"
                          placeholder="Notas"
                        />
                        {editError && <p className="text-[11px] text-red-700">{editError}</p>}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEdit(loc.id)}
                            className="px-3 py-1 text-xs font-semibold bg-blue-700 text-white rounded-md hover:bg-blue-800 cursor-pointer"
                          >
                            Guardar cambios
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3">
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={loc.selectedForRoute}
                            onChange={(e) => onToggleRouteSelection(loc.id, e.target.checked)}
                            aria-label={`Incluir ${loc.name} en ruta Google Maps`}
                            className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer shrink-0"
                          />

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectLocation(loc)}
                                className="text-left group cursor-pointer min-w-0"
                              >
                                <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                                  {orderNum !== null ? `${orderNum}. ` : ''}
                                  {loc.name}
                                </div>
                              </button>

                              {/* Reorder controls */}
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onReorder(loc.id, 'up')}
                                  disabled={realIdx === 0}
                                  className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                  title="Subir orden de parada"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onReorder(loc.id, 'down')}
                                  disabled={realIdx === locations.length - 1}
                                  className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                  title="Bajar orden de parada"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Metadata row: unboxed text with middot separators */}
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                              <span>{categoryLabel(loc.category)}</span>
                              {loc.notes && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{loc.notes}</span>
                                </>
                              )}
                            </div>

                            {/* Coordinates + Copy */}
                            <div className="mt-2 flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-md px-2.5 py-1.5">
                              <span className="font-mono text-[11px] tabular-nums text-slate-800">
                                {formatCoord(loc.lat, 6)}, {formatCoord(loc.lng, 6)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyCoords(loc.id, loc.lat, loc.lng)}
                                className="text-[11px] font-medium text-slate-600 hover:text-blue-700 flex items-center gap-1 shrink-0 cursor-pointer"
                                title="Copiar coordenadas exactas"
                              >
                                {copiedId === loc.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-700" />
                                    <span className="text-emerald-700">Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copiar</span>
                                  </>
                                )}
                              </button>
                            </div>

                            {/* Action Row: OSM -> Google Maps */}
                            <div className="mt-2.5 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <a
                                  href={buildGoogleMapsPinUrl(loc.lat, loc.lng)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 bg-blue-700 text-white text-[11px] font-semibold rounded-md hover:bg-blue-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Google Maps</span>
                                </a>
                                <a
                                  href={buildGoogleMapsDirectionsToPointUrl(loc.lat, loc.lng, travelMode)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 bg-slate-100 text-slate-800 text-[11px] font-medium rounded-md hover:bg-slate-200 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Navigation className="w-3 h-3" />
                                  <span>Ir</span>
                                </a>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditing(loc)}
                                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                                  title="Editar nombre o coordenadas"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteLocation(loc.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 cursor-pointer"
                                  title="Eliminar ubicación"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Connected Google Maps Transfer Dock */}
      <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="text-slate-700">
            <span className="font-semibold text-slate-900">
              {selectedRouteLocations.length}
            </span>{' '}
            {selectedRouteLocations.length === 1 ? 'punto conectado' : 'paradas conectadas'}
            {selectedRouteLocations.length >= 2 && (
              <span className="font-mono tabular-nums text-slate-500">
                {' '}· {routeKm.toFixed(2)} km
              </span>
            )}
          </div>
          <select
            value={travelMode}
            onChange={(e) => onTravelModeChange(e.target.value as TravelMode)}
            aria-label="Modo de transporte para Google Maps"
            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:border-blue-600"
          >
            <option value="driving">En auto</option>
            <option value="walking">A pie</option>
            <option value="bicycling">Bicicleta</option>
            <option value="transit">Transporte</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {googleRouteUrl ? (
            <a
              href={googleRouteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 px-4 py-2.5 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" />
              <span>
                {selectedRouteLocations.length <= 1
                  ? 'Abrir punto en Google Maps'
                  : `Pasar ${selectedRouteLocations.length} paradas a Google Maps`}
              </span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="flex-1 px-4 py-2.5 bg-slate-200 text-slate-500 text-xs font-semibold rounded-lg cursor-not-allowed whitespace-nowrap"
            >
              Marca al menos 1 ubicación
            </button>
          )}
          <button
            type="button"
            onClick={onOpenBridgeView}
            className="px-3 py-2.5 bg-white border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ver enlaces
          </button>
        </div>
      </div>
    </aside>
  );
}
