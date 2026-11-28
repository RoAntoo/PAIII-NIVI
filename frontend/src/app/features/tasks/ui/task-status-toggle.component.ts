import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TaskService } from '../data-access/task-api.service';
import { TaskResponse } from '../domain/task.models';

@Component({
  selector: 'app-task-status-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="icon-button task-check" role="checkbox"
            [attr.aria-checked]="task().status === 'DONE'" [attr.aria-disabled]="saving()"
            [attr.aria-label]="'Completada: ' + task().title" (click)="toggle()">
      <span aria-hidden="true">
        @if (saving()) { <i class="spinner-border spinner-border-sm"></i> }
        @else if (task().status === 'DONE') { <i class="bi bi-check-lg"></i> }
      </span>
    </button>
    <span class="visually-hidden" role="status">{{ saving() ? 'Guardando estado…' : error() }}</span>
    @if (error()) { <span class="task-check-error" [title]="error()"><i class="bi bi-exclamation-circle" aria-hidden="true"></i></span> }
  `,
  styles: `
    :host { position: relative; flex: 0 0 auto; }
    .task-check { min-width: 48px; }
    .task-check span { width: 23px; height: 23px; display: grid; place-items: center; border: 1.5px solid currentColor; border-radius: 7px; font-size: .95rem; }
    .task-check[aria-checked=true] span { background: var(--nivi-action); border-color: var(--nivi-action); color: var(--nivi-white); }
    .task-check-error { position: absolute; inset: auto 2px 0 auto; color: var(--nivi-error); font-size: .8rem; }
  `,
})
export class TaskStatusToggleComponent {
  private readonly api = inject(TaskService);
  private readonly destroyRef = inject(DestroyRef);
  readonly projectId = input.required<number>();
  readonly task = input.required<TaskResponse>();
  readonly updated = output<TaskResponse>();
  readonly failed = output<string>();
  readonly saving = signal(false);
  readonly error = signal('');

  toggle(): void {
    if (this.saving()) return;
    const task = this.task();
    this.saving.set(true);
    this.error.set('');
    this.api.updateTask(this.projectId(), task.id, { status: task.status === 'DONE' ? 'TODO' : 'DONE' }, task.version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => {
          this.updated.emit(updated);
          this.saving.set(false);
        },
        error: (error: HttpErrorResponse) => {
          const message = error.status === 412
            ? 'La tarea cambió. Actualizá la lista antes de volver a intentarlo.'
            : error.error?.message || 'No se pudo cambiar el estado de la tarea.';
          this.error.set(message);
          this.failed.emit(message);
          this.saving.set(false);
        },
      });
  }
}
