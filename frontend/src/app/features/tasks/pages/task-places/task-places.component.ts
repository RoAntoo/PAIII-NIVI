import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Observable, Subscription, TimeoutError, defer, filter, finalize, map, switchMap } from 'rxjs';
import { DeviceCapabilitiesService, PLACE_MODULE } from '../../../../core/device/device-capabilities.service';
import { LocationService, NearbyPosition } from '../../../../core/device/location.service';
import { SettingsService } from '../../../../core/settings/settings.service';
import { Place, PlacesApiService } from '../../data-access/places-api.service';
import { PLACE_LABELS, PlaceCategory, classifyIntent } from '../../domain/intent-classifier';

const maps = registerPlugin<{ openSearch(options: { query: string }): Promise<void> }>('NiviMaps');
let nextNearbyId = 0;

interface NearbyResults {
  approximate: boolean;
  places: { place: Place; distance: string | null }[];
}

@Component({
  selector: 'app-task-places',
  templateUrl: './task-places.component.html',
  styleUrl: './task-places.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TaskPlacesComponent {
  private readonly preferences = inject(SettingsService);
  private readonly capabilities = inject(DeviceCapabilitiesService);
  private readonly location = inject(LocationService);
  private readonly api = inject(PlacesApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dismissed = signal<ReadonlySet<PlaceCategory>>(new Set());
  private readonly association = signal<{ requestedId: string; place: Place } | null>(null);
  private request?: Subscription;

  readonly title = input('');
  readonly disabled = input(false);
  readonly placeId = input<string | null>(null);
  readonly placeIdChange = output<string | null>();
  readonly intent = computed(() => classifyIntent(this.title()));
  private readonly category = computed(() => this.intent()?.category);
  readonly enabled = computed(() => this.preferences.loaded()
    && this.capabilities.moduleAvailable(PLACE_MODULE, this.preferences.settings()));
  readonly suggestion = computed(() => {
    const intent = this.intent();
    return this.enabled() && !this.disabled() && intent && !this.dismissed().has(intent.category) ? intent : null;
  });
  readonly associatedPlace = computed(() => {
    const id = this.placeId();
    const association = this.association();
    return association && association.requestedId === id ? association.place : id ? this.api.knownPlace(id) ?? null : null;
  });
  readonly labels = PLACE_LABELS;
  readonly resultsId = `nearby-places-${++nextNearbyId}`;
  readonly expanded = signal(false);
  readonly nearby = signal<NearbyResults | null>(null);
  readonly pending = signal<'nearby' | 'details' | null>(null);
  readonly searchError = signal('');
  readonly detailsError = signal('');
  readonly mapsError = signal('');

  constructor() {
    effect(() => {
      const enabled = this.enabled();
      this.category();
      untracked(() => {
        if (!enabled || this.pending() === 'nearby') this.request?.unsubscribe();
        this.expanded.set(false);
        this.nearby.set(null);
        this.searchError.set('');
        this.mapsError.set('');
        if (!enabled) {
          this.association.set(null);
          this.detailsError.set('');
        }
      });
    });
  }

  dismiss(): void {
    const category = this.category();
    if (category) this.dismissed.update(previous => new Set([...previous, category]));
    this.closeResults();
    this.nearby.set(null);
    this.searchError.set('');
  }

  toggleResults(): void {
    if (this.expanded()) this.closeResults();
    else if (this.nearby()) this.expanded.set(true);
    else this.search();
  }

  closeResults(): void {
    if (this.pending() === 'nearby') this.request?.unsubscribe();
    this.expanded.set(false);
  }

  search(): void {
    const intent = this.suggestion();
    if (!intent || this.pending()) return;

    this.expanded.set(true);
    this.searchError.set('');
    this.mapsError.set('');
    this.nearby.set(null);
    const search = defer(() => this.location.locate()).pipe(
      filter(() => this.suggestion()?.category === intent.category),
      switchMap(position => this.api.searchNearby({
        lat: position.lat,
        lng: position.lng,
        category: intent.category,
        radius: Math.min(5_000, Math.max(3_000, Math.ceil(position.accuracyMeters / 500) * 500)),
      }).pipe(map(places => ({
        approximate: position.accuracyMeters >= 1_000,
        places: places.map(place => ({ place, meters: distanceMeters(position, place) }))
          .sort((left, right) => (left.meters ?? Infinity) - (right.meters ?? Infinity))
          .slice(0, 8)
          .map(({ place, meters }) => ({ place, distance: position.accuracyMeters < 1_000 ? distanceLabel(meters) : null })),
      })))),
    );
    this.run(search, 'nearby', result => this.nearby.set(result), this.searchError.set);
  }

  loadAssociatedPlace(): void {
    const id = this.placeId();
    if (!id || !this.enabled() || this.disabled() || this.pending()) return;

    this.detailsError.set('');
    this.run(this.api.getPlace(id), 'details', place => {
      if (id === this.placeId() && this.enabled()) this.association.set({ requestedId: id, place });
    }, this.detailsError.set);
  }

  select(place: Place): void {
    if (!this.suggestion()) return;
    this.association.set({ requestedId: place.id, place });
    this.api.remember(place);
    this.placeIdChange.emit(place.id);
    this.closeResults();
    this.detailsError.set('');
  }

  remove(): void {
    if (this.disabled()) return;
    if (this.pending() === 'details') this.request?.unsubscribe();
    this.placeIdChange.emit(null);
    this.detailsError.set('');
  }

  mapsUrl(place: Place): string {
    const hasCoordinates = place.lat !== null && place.lng !== null;
    const query = hasCoordinates ? `${place.lat},${place.lng}` : [place.name, place.address].filter(Boolean).join(', ');
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
    return place.source === 'osm' ? url : `${url}&destination_place_id=${encodeURIComponent(place.id)}`;
  }

  mapsCategoryUrl(category: PlaceCategory): string {
    return googleMapsSearchUrl(`${this.mapsQuery(category)} cerca de mí`);
  }

  openMaps(event: MouseEvent, category: PlaceCategory): void {
    if (!Capacitor.isPluginAvailable('NiviMaps')) return;
    event.preventDefault();
    this.mapsError.set('');
    void maps.openSearch({ query: this.mapsQuery(category) }).catch(() => {
      this.mapsError.set('No se pudo abrir Google Maps. Podés reintentar.');
    });
  }

  private mapsQuery(category: PlaceCategory): string {
    return category === 'LABORATORY' ? 'laboratorios clínicos' : this.labels[category];
  }

  private run<T>(
    operation: Observable<T>,
    type: 'nearby' | 'details',
    next: (result: T) => void,
    showError: (message: string) => void,
  ): void {
    this.pending.set(type);
    this.request = operation.pipe(takeUntilDestroyed<T>(this.destroyRef), finalize(() => this.pending.set(null))).subscribe({
      next,
      error: error => showError(errorMessage(error)),
    });
  }
}

function googleMapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function distanceMeters(origin: NearbyPosition, place: Place): number | null {
  if (place.lat === null || place.lng === null) return null;
  const radians = Math.PI / 180;
  const dLat = (place.lat - origin.lat) * radians;
  const dLng = (place.lng - origin.lng) * radians;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(origin.lat * radians) * Math.cos(place.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

function distanceLabel(meters: number | null): string | null {
  if (meters === null) return null;
  if (meters < 100) return 'Menos de 100 m en línea recta';
  const distance = meters < 1_000
    ? `${Math.round(meters / 10) * 10} m`
    : `${(meters / 1_000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`;
  return `${distance} en línea recta`;
}

function errorMessage(error: unknown): string {
  if (error instanceof TimeoutError) return 'La búsqueda tardó demasiado. Podés reintentar.';
  if (error instanceof HttpErrorResponse) {
    switch (error.status) {
      case 0: return 'No pudimos conectar con la búsqueda de lugares. Revisá internet y reintentá.';
      case 404: return 'El lugar asociado ya no está disponible. Podés quitarlo o elegir otro.';
      case 429: return 'Alcanzamos el límite de búsquedas. Probá de nuevo en un minuto.';
      case 503: return error.error?.code === 'PLACES_UNCONFIGURED'
        ? 'La búsqueda de lugares dentro de NIVI todavía no está configurada.'
        : 'La búsqueda de lugares no está disponible por el momento.';
      case 504: return 'La búsqueda tardó demasiado. Podés reintentar.';
      default: return 'No pudimos consultar los lugares. Podés reintentar.';
    }
  }
  return error instanceof Error ? error.message : 'No pudimos obtener la ubicación. Podés reintentar.';
}
