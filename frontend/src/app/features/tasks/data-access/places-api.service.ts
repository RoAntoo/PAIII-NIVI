import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { TimeoutError, catchError, map, of, tap, throwError, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { PlaceCategory } from '../domain/intent-classifier';

export interface Place {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  attributions: { provider: string; providerUri: string | null }[];
  source?: 'osm';
}

export interface NearbySearch {
  lat: number;
  lng: number;
  category: PlaceCategory;
  radius: number;
}

const OVERPASS_URL = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter';
const osmId = /^osm-(node|way|relation)-([1-9][0-9]{0,15})$/;
const osmFilters: Record<PlaceCategory, readonly string[]> = {
  HARDWARE: ['[shop~"^(hardware|doityourself)$"]'],
  LABORATORY: ['[healthcare=laboratory]'],
  PHARMACY: ['[amenity=pharmacy]', '[healthcare=pharmacy]'],
  CLOTHING: ['[shop~"^(clothes|fashion|boutique)$"]'],
  GROCERY: ['[shop~"^(supermarket|convenience|grocery)$"]'],
};

interface OsmElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

@Injectable({ providedIn: 'root' })
export class PlacesApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/places`;
  private readonly osmPlaces = signal(new Map<string, Place>());

  searchNearby(search: NearbySearch) {
    return this.http.post<Place[]>(`${this.baseUrl}/nearby`, search).pipe(
      timeout(12_000),
      catchError(error => {
        if (!canUseOpenStreetMap(error, search.category)) return throwError(() => error);
        const area = `(around:${Math.round(search.radius)},${search.lat.toFixed(3)},${search.lng.toFixed(3)})`;
        const selectors = osmFilters[search.category].map(filter => `nwr${filter}[name]${area};`).join('');
        return this.queryOsm(`(${selectors});`);
      }),
    );
  }

  getPlace(id: string) {
    const osm = osmId.exec(id);
    if (osm) {
      const cached = this.knownPlace(id);
      if (cached) return of(cached);
      return this.queryOsm(`${osm[1]}(id:${osm[2]});`).pipe(map(places => {
        const place = places.find(candidate => candidate.id === id);
        if (!place) throw new HttpErrorResponse({ status: 404 });
        return place;
      }), tap(place => this.remember(place)));
    }
    return this.http.get<Place>(`${this.baseUrl}/${encodeURIComponent(id)}`).pipe(timeout(12_000));
  }

  knownPlace(id: string): Place | undefined {
    return this.osmPlaces().get(id);
  }

  remember(place: Place): void {
    if (place.source !== 'osm' || this.osmPlaces().has(place.id)) return;
    this.osmPlaces.update(previous => new Map([...Array.from(previous).slice(-63), [place.id, place]]));
  }

  private queryOsm(query: string) {
    const body = new HttpParams().set('data', `[out:json][timeout:8][maxsize:16777216];${query}out center 350;`);
    return this.http.post<{ elements?: OsmElement[]; remark?: string }>(OVERPASS_URL, body, { referrerPolicy: 'no-referrer', withCredentials: false }).pipe(
      timeout(18_000),
      map(response => {
        if (response.remark || !Array.isArray(response.elements)) throw new HttpErrorResponse({ status: 502 });
        return response.elements.map(osmPlace).filter(place => place !== null);
      }),
    );
  }
}

function canUseOpenStreetMap(error: unknown, category: PlaceCategory): boolean {
  return error instanceof TimeoutError || (error instanceof HttpErrorResponse
    && (error.status === 0 || error.status >= 500
      || (error.status === 400 && (category === 'CLOTHING' || category === 'GROCERY'))));
}

function osmPlace(element: OsmElement): Place | null {
  const id = `osm-${element.type}-${element.id}`;
  const tags = element.tags;
  if (!tags) return null;
  const name = typeof tags['name'] === 'string' ? tags['name'].trim() : '';
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  if (!osmId.test(id) || !name || typeof lat !== 'number' || typeof lng !== 'number'
      || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  const street = tags['addr:street'] ?? tags['addr:place'];
  const address = tags['addr:full'] || (street ? [street, tags['addr:housenumber']].filter(Boolean).join(' ') : null);
  return { id, name, address, lat, lng, attributions: [], source: 'osm' };
}
