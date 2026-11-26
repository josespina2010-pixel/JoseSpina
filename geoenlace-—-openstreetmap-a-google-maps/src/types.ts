export type LocationCategory = 'general' | 'trabajo' | 'ruta' | 'logistica' | 'turismo';

export type TravelMode = 'driving' | 'walking' | 'bicycling' | 'transit';

export type MapLayerId = 'osm-standard' | 'osm-topo' | 'carto-light' | 'carto-dark';

export interface SavedLocation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  zoom: number;
  address: string;
  notes: string;
  category: LocationCategory;
  selectedForRoute: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GeocodeResult {
  displayName: string;
  lat: number;
  lng: number;
  type: string;
  osmId?: string;
}

export interface DraftPin {
  lat: number;
  lng: number;
  address: string;
  isResolving: boolean;
}
