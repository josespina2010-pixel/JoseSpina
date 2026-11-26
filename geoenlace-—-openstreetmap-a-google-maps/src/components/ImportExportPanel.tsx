import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Globe,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SavedLocation } from '../types';
import { formatCoord, parseBulkLocationsText } from '../lib/geo';

interface ImportExportPanelProps {
  locations: SavedLocation[];
  onBulkImport: (items: Array<{ name: string; lat: number; lng: number; notes: string }>) => Promise<void>;
  onClearAll: () => Promise<void>;
  onGoToMap: () => void;
}

const SAMPLE_INPUT = `Museo del Prado, 40.413782, -3.692127
Templo de Debod, 40.424022, -3.717769
https://www.google.com/maps/search/?api=1&query=40.415261,-3.684499`;

export function ImportExportPanel({
  locations,
  onBulkImport,
  onClearAll,
  onGoToMap,
}: ImportExportPanelProps) {
  const [rawText, setRawText] = useState('');
  const [selectedOnlyExport, setSelectedOnlyExport] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const parsedItems = useMemo(() => parseBulkLocationsText(rawText), [rawText]);

  const handleImport = async () => {
    if (parsedItems.length === 0) return;
    setIsImporting(true);
    setImportSuccess(null);
    try {
      await onBulkImport(parsedItems);
      setImportSuccess(`Se importaron ${parsedItems.length} ubicaciones exactas al mapa OpenStreetMap.`);
      setRawText('');
    } finally {
      setIsImporting(false);
    }
  };

  const querySuffix = selectedOnlyExport ? '?selectedOnly=true' : '';
  const selectedCount = locations.filter((l) => l.selectedForRoute).length;

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-8">
        <div className="border-b border-slate-200 pb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Importar y Exportar Coordenadas
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Carga coordenadas en lote hacia OpenStreetMap o descarga archivos KML y CSV preparados para importar en Google My Maps.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Export Section */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Download className="w-5 h-5 text-blue-700" />
                  <span>Exportar hacia Google My Maps y GPS</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedOnlyExport
                    ? `Exportando ${selectedCount} paradas marcadas`
                    : `Exportando todas las ${locations.length} ubicaciones guardadas`}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={selectedOnlyExport}
                  onChange={(e) => setSelectedOnlyExport(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>Solo marcadas</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href={`/api/export/kml${querySuffix}`}
                download="ubicaciones-google-maps.kml"
                className="p-4 rounded-lg border border-blue-200 bg-blue-50/50 hover:bg-blue-50 transition-colors block"
              >
                <div className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span>KML · Google My Maps</span>
                  <Download className="w-4 h-4 text-blue-700" />
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Formato nativo de Google Earth y Google My Maps con nombres, notas y coordenadas exactas.
                </p>
              </a>

              <a
                href={`/api/export/csv${querySuffix}`}
                download="ubicaciones-google-maps.csv"
                className="p-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors block"
              >
                <div className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span>CSV · Tabla y My Maps</span>
                  <FileSpreadsheet className="w-4 h-4 text-slate-700" />
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Incluye columnas de Latitud, Longitud y ambos enlaces directos de OSM y Google Maps.
                </p>
              </a>

              <a
                href={`/api/export/gpx${querySuffix}`}
                download="ubicaciones-osm.gpx"
                className="p-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors block"
              >
                <div className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span>GPX 1.1 · Dispositivos GPS</span>
                  <Globe className="w-4 h-4 text-slate-700" />
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Estándar universal de waypoints compatible con Garmin, OsmAnd y apps de navegación.
                </p>
              </a>

              <a
                href={`/api/export/geojson${querySuffix}`}
                download="ubicaciones-osm.geojson"
                className="p-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors block"
              >
                <div className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                  <span>GeoJSON · RFC 7946</span>
                  <Download className="w-4 h-4 text-slate-700" />
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Colección espacial lista para QGIS, Leaflet o integraciones web GIS.
                </p>
              </a>
            </div>

            <div className="border-t border-slate-200 pt-4 text-xs text-slate-600 space-y-1.5">
              <div className="font-semibold text-slate-800">
                Cómo pasar decenas o cientos de puntos a Google Maps en 3 pasos:
              </div>
              <p>1. Descarga el archivo <span className="font-mono font-medium">KML</span> desde el botón superior.</p>
              <p>
                2. Abre{' '}
                <a
                  href="https://www.google.com/maps/d/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-700 font-medium underline"
                >
                  Google My Maps (google.com/maps/d)
                </a>{' '}
                y crea un mapa nuevo.
              </p>
              <p>3. Haz clic en "Importar" y sube el archivo KML: todas tus ubicaciones aparecerán conectadas con precisión exacta.</p>
            </div>

            {locations.length > 0 && (
              <div className="border-t border-slate-200 pt-4 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  Gestión de lista ({locations.length} ubicaciones guardadas)
                </span>
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Vaciar ubicaciones</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onClearAll();
                        setConfirmClear(false);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 cursor-pointer"
                    >
                      Confirmar borrado
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Import Section */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Upload className="w-5 h-5 text-blue-700" />
                  <span>Importar coordenadas a OpenStreetMap</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Pega pares <span className="font-mono">lat, lng</span>, líneas CSV, GeoJSON o enlaces de Google Maps.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_INPUT)}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cargar ejemplo
              </button>
            </div>

            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={6}
              placeholder={`Ejemplo:\nPuerta del Sol, 40.416947, -3.703528\n40.415363, -3.707398\nhttps://www.google.com/maps/@40.419991,-3.688737,16z`}
              className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600"
            />

            {parsedItems.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-700">
                  Vista previa detectada: {parsedItems.length}{' '}
                  {parsedItems.length === 1 ? 'coordenada válida' : 'coordenadas válidas'}
                </div>
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
                  {parsedItems.map((item, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-800 truncate">{item.name}</span>
                      <span className="font-mono tabular-nums text-slate-600 shrink-0">
                        {formatCoord(item.lat, 6)}, {formatCoord(item.lng, 6)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {importSuccess && (
              <div className="flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-lg px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{importSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={onGoToMap}
                  className="font-semibold underline whitespace-nowrap cursor-pointer"
                >
                  Ver en mapa
                </button>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleImport}
                disabled={parsedItems.length === 0 || isImporting}
                className="px-4 py-2.5 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-45 transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {isImporting
                    ? 'Importando...'
                    : `Importar ${parsedItems.length || ''} a OpenStreetMap`}
                </span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
