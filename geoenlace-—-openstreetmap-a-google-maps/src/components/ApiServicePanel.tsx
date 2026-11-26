import { useState } from 'react';
import { Check, Copy, Play, Server } from 'lucide-react';

interface EndpointSpec {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  description: string;
  testableUrl?: string;
}

const ENDPOINTS: EndpointSpec[] = [
  {
    method: 'GET',
    path: '/api/locations',
    description: 'Devuelve todas las ubicaciones guardadas con sus coordenadas WGS84 (EPSG:4326).',
    testableUrl: '/api/locations',
  },
  {
    method: 'GET',
    path: '/api/bridge/google-maps?mode=driving&selectedOnly=true',
    description: 'Genera la URL de ruta conectada y los enlaces exactos pin/direcciones/Street View para Google Maps.',
    testableUrl: '/api/bridge/google-maps?mode=driving&selectedOnly=true',
  },
  {
    method: 'POST',
    path: '/api/locations',
    description: 'Guarda una nueva coordenada { name, lat, lng, address, notes, category } y devuelve sus enlaces OSM y Google Maps.',
  },
  {
    method: 'GET',
    path: '/api/export/kml',
    description: 'Descarga el archivo KML oficial listo para importar en Google My Maps.',
    testableUrl: '/api/export/kml',
  },
  {
    method: 'GET',
    path: '/api/export/geojson',
    description: 'Exporta las ubicaciones como FeatureCollection GeoJSON (orden [lng, lat]).',
    testableUrl: '/api/export/geojson',
  },
  {
    method: 'GET',
    path: '/api/geocode/reverse?lat=40.416947&lng=-3.703528',
    description: 'Proxy hacia OpenStreetMap Nominatim para geocodificación inversa de coordenadas.',
    testableUrl: '/api/geocode/reverse?lat=40.416947&lng=-3.703528',
  },
];

export function ApiServicePanel() {
  const [activeResponse, setActiveResponse] = useState<string | null>(null);
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const runTest = async (url: string) => {
    setIsLoading(true);
    setActiveUrl(url);
    try {
      const res = await fetch(url);
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('json')) {
        const json = await res.json();
        setActiveResponse(JSON.stringify(json, null, 2));
      } else {
        const text = await res.text();
        setActiveResponse(text);
      }
    } catch {
      setActiveResponse('Error ejecutando petición al servicio web.');
    } finally {
      setIsLoading(false);
    }
  };

  const copyCurl = async (path: string, method: string) => {
    const cmd =
      method === 'POST'
        ? `curl -X POST "${origin}${path}" -H "Content-Type: application/json" -d '{"name":"Punto Demo","lat":40.416947,"lng":-3.703528}'`
        : `curl "${origin}${path}"`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedPath(path);
      setTimeout(() => setCopiedPath((c) => (c === path ? null : c)), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        <div className="border-b border-slate-200 pb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Server className="w-6 h-6 text-blue-700" />
            <span>API del Servicio Web</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Consume o integra las ubicaciones guardadas y enlaces de transferencia OSM ↔ Google Maps mediante endpoints REST JSON, KML y GeoJSON.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Endpoint List */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {ENDPOINTS.map((ep) => (
              <div key={ep.path} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-semibold text-blue-800 shrink-0">
                      {ep.method}
                    </span>
                    <code className="font-mono text-xs text-slate-900 break-all">
                      {ep.path}
                    </code>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyCurl(ep.path, ep.method)}
                      className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedPath === ep.path ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="text-emerald-700">curl</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>curl</span>
                        </>
                      )}
                    </button>

                    {ep.testableUrl && (
                      <button
                        type="button"
                        onClick={() => runTest(ep.testableUrl!)}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Probar</span>
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-600">{ep.description}</p>
              </div>
            ))}
          </div>

          {/* Live Inspector */}
          <div className="lg:col-span-5 bg-slate-900 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                {activeUrl ? `Respuesta: ${activeUrl}` : 'Inspector de respuesta en vivo'}
              </span>
              {isLoading && <span className="text-xs text-blue-300">Cargando...</span>}
            </div>
            <pre className="p-4 text-xs font-mono text-slate-200 overflow-auto max-h-[460px] leading-relaxed whitespace-pre-wrap break-words">
              {activeResponse ||
                'Haz clic en "Probar" en cualquier endpoint de la izquierda para inspeccionar la salida real del servicio web.'}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
