import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, signal } from '@angular/core';
import { ReminderService } from '../../../../core/device/reminder.service';

@Component({
  selector: 'app-task-reminder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (reminders.enabled() || at()) {
      <section class="reminder-panel mb-3" aria-labelledby="reminder-label">
        <div class="reminder-heading">
          <h3 id="reminder-label"><i class="bi bi-bell" aria-hidden="true"></i> Recordarme</h3>
          @if (reminders.enabled()) {
            <button class="reminder-switch" type="button" role="switch" aria-labelledby="reminder-label"
                    [attr.aria-checked]="expanded()" aria-controls="reminder-fields"
                    [disabled]="disabled() || checking()" (click)="toggle()">
              <span aria-hidden="true"><i class="bi bi-check2"></i></span>
            </button>
          }
        </div>
        @if (reminders.enabled()) {
          <div id="reminder-fields" [hidden]="!expanded()">
            <label for="reminder-date" class="form-label"><i class="bi bi-calendar-event" aria-hidden="true"></i> Fecha y hora</label>
            <input id="reminder-date" type="datetime-local" class="form-control" [value]="localDate()"
                   [disabled]="disabled() || checking()" aria-describedby="reminder-hint" (change)="change($event)">
            <p class="form-text mb-0" id="reminder-hint">Android puede entregar la notificación después de la hora elegida.</p>
          </div>
        } @else {
          <p>Activá Recordatorios en Ajustes para programar otro aviso.</p>
          <button type="button" class="btn btn-outline-secondary" [disabled]="disabled() || checking()"
                  (click)="clear()">Quitar recordatorio</button>
        }
        @if (checking()) { <p class="small mt-2 mb-0" role="status">Comprobando permiso de notificaciones…</p> }
        @if (message()) { <p class="small mt-2 mb-0" role="status">{{ message() }}</p> }
      </section>
    }
  `,
  styles: `
    .reminder-panel { border-top: 1px solid var(--nivi-border); padding-top: 8px; }
    .reminder-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .reminder-heading h3 { margin: 0; font-size: 1rem; }
    .reminder-switch { background: transparent; color: var(--nivi-text); border: 0; min-height: 48px; min-width: 52px; padding: 0; display: grid; place-items: center; }
    .reminder-switch > span { display: flex; align-items: center; width: 44px; height: 26px; padding: 3px; border: 1px solid var(--nivi-field-border); border-radius: var(--nivi-pill); background: var(--nivi-disabled); }
    .reminder-switch i { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: var(--nivi-muted); color: transparent; font-size: .75rem; }
    .reminder-switch[aria-checked=true] > span { justify-content: flex-end; border-color: var(--nivi-action); background: var(--nivi-action); }
    .reminder-switch[aria-checked=true] i { background: var(--nivi-white); color: var(--nivi-action); }
    .reminder-switch:disabled { opacity: .65; }
  `,
})
export class TaskReminderComponent {
  private readonly destroyRef = inject(DestroyRef);
  readonly reminders = inject(ReminderService);
  readonly at = model<string | null>(null);
  readonly disabled = input(false);
  readonly checking = signal(false);
  readonly message = signal('');
  private readonly configuring = signal(false);
  readonly expanded = computed(() => this.configuring() || !!this.at());
  readonly localDate = computed(() => {
    const value = this.at();
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });

  toggle(): void {
    if (this.expanded()) {
      this.configuring.set(false);
      this.clear();
    } else {
      this.configuring.set(true);
    }
  }

  async change(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const date = new Date(field.value);
    this.message.set('');
    if (!field.value) return this.clear();
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
      this.message.set('Elegí una fecha y hora futuras.');
      field.value = this.localDate();
      return;
    }
    const previous = this.at();
    this.checking.set(true);
    try {
      const granted = await this.reminders.requestPermission();
      if (this.destroyRef.destroyed) return;
      if (date.getTime() <= Date.now()) {
        this.at.set(previous);
        this.message.set('La hora elegida ya pasó. Elegí otra fecha y hora.');
        field.value = this.localDate();
      } else if (granted) this.at.set(date.toISOString());
      else {
        this.message.set('Android bloqueó las notificaciones. Podés guardar la tarea sin este recordatorio.');
        field.value = this.localDate();
      }
    } finally {
      this.checking.set(false);
    }
  }

  clear(): void {
    this.at.set(null);
    this.message.set('');
  }
}
