import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Navigation,
  Route as RouteIcon,
} from 'lucide-react';
import type { SavedLocation, TravelMode } from '../types';
import { GoogleMapsPreview } from './GoogleMapsPreview';
import {
  buildGoogleMapsDirectionsToPointUrl,
  buildGoogleMapsPinUrl,
  buildGoogleMapsRouteUrl,
  buildGoogleMapsStreetViewUrl,
  buildOpenStreetMapUrl,
  formatCoord,
  haversineKm,
  toDMS,
  totalRouteDistanceKm,
} from '../lib/geo';

interface BridgePanelProps {
  locations: SavedLocation[];
  travelMode: TravelMode;
  onTravelModeChange: (mode: TravelMode) => void;
  onToggleRouteSelection: (id: string, selected: boolean) => Promise<void>;
  onJumpToMap: (loc: SavedLocation) => void;
}

export function BridgePanel({
  locations,
  travelMode,
  onTravelModeChange,
  onToggleRouteSelection,
  onJumpToMap,
}: BridgePanelProps) {
  const [startFromCurrent, setStartFromCurrent] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selected = locations.filter((l) => l.selectedForRoute);
  const routeUrl = buildGoogleMapsRouteUrl(selected, travelMode, startFromCurrent);
  const totalKm = totalRouteDistanceKm(selected);
  const hasWaypointLimitNote = selected.length > (startFromCurrent ? 10 : 11);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-8">
        {/* Page Heading */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Puente OpenStreetMap a Google Maps
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
              Todas las ubicaciones marcadas en OpenStreetMap utilizan el sistema geodésico{' '}
              <span className="font-mono font-medium text-slate-800">WGS84 (EPSG:4326)</span>{' '}
              en orden exacto <span className="font-mono font-medium text-slate-800">latitud,longitud</span>{' '}
              para fijar el pin sin desplazamiento de direcciones en Google Maps.
            </p>
          </div>
          <a
            href="/api/export/kml"
            download="ubicaciones-google-maps.kml"
            className="px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-100 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start md:self-auto"
          >
            <Download className="w-4 h-4 text-blue-700" />
            <span>Descargar KML para Google My Maps</span>
          </a>
        </div>

        {/* Multi-Stop Route Transfer Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <RouteIcon className="w-5 h-5 text-blue-700" />
                <span>Transferencia de ruta multi-parada</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {selected.length} paradas seleccionadas · Distancia geodésica acumulada:{' '}
                <span className="font-mono tabular-nums font-medium text-slate-800">
                  {totalKm.toFixed(2)} km
                </span>
              </p>
            </div>

            {/* Interactive Controls: Travel Mode + Origin */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'driving', label: 'Auto' },
                    { id: 'walking', label: 'A pie' },
                    { id: 'bicycling', label: 'Bicicleta' },
                    { id: 'transit', label: 'Transporte' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onTravelModeChange(mode.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      travelMode === mode.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={startFromCurrent}
                  onChange={(e) => setStartFromCurrent(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>Partir desde mi GPS actual</span>
              </label>
            </div>
          </div>

          {hasWaypointLimitNote && (
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
              Google Maps admite hasta 11 puntos en enlaces de ruta directa (1 origen + 9 paradas + 1 destino).
              El enlace incluirá los primeros puntos; para transferir todas las {selected.length} ubicaciones sin límite, usa el archivo{' '}
              <a href="/api/export/kml" className="font-semibold underline">
                KML para Google My Maps
              </a>.
            </div>
          )}

          {/* Generated URL Inspector */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-slate-500 mb-1">
                Enlace directo conectado (WGS84 lat,lng)
              </div>
              <div className="font-mono text-xs text-slate-800 break-all select-all">
                {routeUrl || 'Selecciona al menos una ubicación en la tabla inferior para generar el enlace.'}
              </div>
            </div>

            {routeUrl && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyValue('route-url', routeUrl)}
                  className="px-3 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'route-url' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span className="text-emerald-700">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar URL</span>
                    </>
                  )}
                </button>
                <a
                  href={routeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir en Google Maps</span>
                </a>
              </div>
            )}
          </div>

          {/* Ordered Stop Sequence Preview */}
          {selected.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <div className="text-xs font-medium text-slate-500 mb-2.5">
                Secuencia de paradas conectadas:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {selected.map((loc, idx) => {
                  const prev = idx > 0 ? selected[idx - 1] : null;
                  const segKm = prev ? haversineKm(prev.lat, prev.lng, loc.lat, loc.lng) : null;
                  return (
                    <div
                      key={loc.id}
                      className="px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {idx + 1}. {loc.name}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-600 mt-0.5">
                          {formatCoord(loc.lat, 6)}, {formatCoord(loc.lng, 6)}
                        </div>
                      </div>
                      {segKm !== null && (
                        <span className="font-mono text-[11px] tabular-nums text-blue-800 shrink-0">
                          +{segKm.toFixed(2)} km
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Live Google Maps Preview using provisioned API Key */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Verificación en vivo sobre Google Maps
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Coordenadas exactas guardadas en OpenStreetMap proyectadas directamente en el SDK oficial de Google Maps.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 whitespace-nowrap">
              {locations.length} marcadores · {selected.length} en ruta
            </span>
          </div>
          <GoogleMapsPreview locations={locations} heightClassName="h-[420px]" />
        </section>

        {/* Coordinate Parity Table */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Matriz de coordenadas guardadas ({locations.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativa directa entre el pin en OpenStreetMap y los enlaces exactos de Google Maps.
              </p>
            </div>
          </div>

          {locations.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No hay ubicaciones guardadas todavía. Vuelve a "Mapa y Puntos" para marcar coordenadas en OpenStreetMap.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-10">Ruta</th>
                    <th className="py-3 px-4">Ubicación</th>
                    <th className="py-3 px-4">WGS84 Decimal (lat, lng)</th>
                    <th className="py-3 px-4 hidden xl:table-cell">Grados DMS</th>
                    <th className="py-3 px-4 text-right">Conexión directa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {locations.map((loc) => {
                    const gPin = buildGoogleMapsPinUrl(loc.lat, loc.lng);
                    const gDir = buildGoogleMapsDirectionsToPointUrl(loc.lat, loc.lng, travelMode);
                    const gPano = buildGoogleMapsStreetViewUrl(loc.lat, loc.lng);
                    const osmUrl = buildOpenStreetMapUrl(loc.lat, loc.lng, loc.zoom);

                    return (
                      <tr key={loc.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            checked={loc.selectedForRoute}
                            onChange={(e) => onToggleRouteSelection(loc.id, e.target.checked)}
                            aria-label={`Seleccionar ${loc.name}`}
                            className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 max-w-[240px]">
                          <button
                            type="button"
                            onClick={() => onJumpToMap(loc)}
                            className="font-semibold text-slate-900 hover:text-blue-700 text-left block truncate cursor-pointer"
                          >
                            {loc.name}
                          </button>
                          {loc.address && (
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {loc.address}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span>
                              {formatCoord(loc.lat, 6)}, {formatCoord(loc.lng, 6)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                copyValue(
                                  `c-${loc.id}`,
                                  `${formatCoord(loc.lat, 6)}, ${formatCoord(loc.lng, 6)}`
                                )
                              }
                              className="p-1 text-slate-400 hover:text-blue-700 cursor-pointer"
                              title="Copiar coordenadas"
                            >
                              {copiedKey === `c-${loc.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap hidden xl:table-cell">
                          <div>{toDMS(loc.lat, true)}</div>
                          <div>{toDMS(loc.lng, false)}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <a
                              href={osmUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap"
                            >
                              OSM.org
                            </a>
                            <a
                              href={gPin}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 bg-blue-700 text-white font-semibold rounded-md hover:bg-blue-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Google Maps</span>
                            </a>
                            <a
                              href={gDir}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Navigation className="w-3 h-3" />
                              <span>Ruta</span>
                            </a>
                            <a
                              href={gPano}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                              title="Abrir Street View en esta coordenada exacta"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Street View</span>
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
