import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DeviceCapabilitiesService, OCR_MODULE, QR_MODULE, VOICE_MODULE } from '../../../core/device/device-capabilities.service';
import { SettingsService } from '../../../core/settings/settings.service';

@Component({
  selector: 'app-task-method-picker',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="nivi-narrow" aria-labelledby="method-title">
      <div class="method-heading">
        <div>
          <h2 id="method-title">Agregar tarea</h2>
          <p class="text-muted mb-0">Elegí cómo querés cargarla.</p>
        </div>
        <img src="nivi/portapapeles.svg" width="100" height="81" alt="">
      </div>

      <div class="nivi-stack">
        @for (option of options; track option.route) {
          <a class="nivi-row nivi-card method-row" [class.scan-method]="option.route === 'ocr'"
             [routerLink]="option.module && !available(option.module) ? ['/settings'] : [...taskPath, option.route]"
             [fragment]="option.module && !available(option.module) ? option.module.key + '-ajuste' : undefined" (click)="choose.emit()">
            <span class="row-icon"><i [class]="'bi bi-' + option.icon" aria-hidden="true"></i></span>
            <span class="row-copy">
              <strong>{{ option.label }}</strong>
              <small>{{ option.module && !available(option.module) ? capabilities.status(option.module, preferences.settings()) : option.description }}</small>
            </span>
            <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </a>
        }
      </div>

      <button type="button" class="btn btn-outline-secondary w-100 mt-3" (click)="choose.emit()">Cancelar</button>
    </section>
  `,
  styles: `
    .method-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 0 14px; }
    .method-heading img { width: clamp(72px, 26vw, 100px); height: auto; }
    .method-row { min-height: 74px; }
    .method-row.scan-method { background: var(--nivi-mint); border-color: var(--nivi-action); }
  `,
})
export class TaskMethodPickerComponent {
  readonly choose = output<void>();
  readonly taskPath = ['/projects', inject(ActivatedRoute).snapshot.paramMap.get('projectId'), 'tasks'];
  readonly preferences = inject(SettingsService);
  readonly capabilities = inject(DeviceCapabilitiesService);
  readonly options = [
    { route: 'voice', icon: 'mic', label: 'Dictar tarea', description: 'Decilo en voz alta y revisá la transcripción.', module: VOICE_MODULE },
    { route: 'ocr', icon: 'camera', label: 'Escanear lista (OCR)', description: 'Sacá una foto de una lista para digitalizarla.', module: OCR_MODULE },
    { route: 'new', icon: 'pencil', label: 'Escribir tarea', description: 'Cargá una tarea manualmente.', module: null },
    { route: 'qr', icon: 'qr-code-scan', label: 'Escanear QR', description: 'Importá una plantilla de NIVI.', module: QR_MODULE },
  ];

  available(module: typeof VOICE_MODULE): boolean {
    return this.preferences.loaded() && this.capabilities.moduleAvailable(module, this.preferences.settings());
  }
}
