import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { TaskService } from '../data-access/task-api.service';
import { TaskResponse } from '../domain/task.models';
import { TaskPlacesComponent } from '../pages/task-places/task-places.component';

@Component({
  selector: 'app-saved-task-places',
  imports: [TaskPlacesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-task-places [title]="title() ?? task().title"
                     [placeId]="task().placeId ?? null" (placeIdChange)="savePlace($event)"
                     [disabled]="disabled() || saving()" />
    @if (saving()) { <p class="small" role="status">Guardando el lugar…</p> }
    @if (error()) { <p class="alert alert-danger" role="alert">{{ error() }}</p> }
  `,
})
export class SavedTaskPlacesComponent {
  private readonly api = inject(TaskService);
  private readonly destroyRef = inject(DestroyRef);
  readonly task = input.required<TaskResponse>();
  readonly title = input<string>();
  readonly projectId = input.required<number>();
  readonly disabled = input(false);
  readonly updated = output<TaskResponse>();
  readonly saving = signal(false);
  readonly error = signal('');

  savePlace(placeId: string | null): void {
    const task = this.task();
    if (this.disabled() || this.saving() || (task.placeId ?? null) === placeId) return;
    this.saving.set(true);
    this.error.set('');
    this.api.updateTask(this.projectId(), task.id, { placeId }, task.version).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: updated => this.updated.emit(updated),
      error: (failure: HttpErrorResponse) => this.error.set(failure.status === 412
        ? 'La tarea cambió. Volvé a abrirla antes de vincular el lugar.'
        : 'No se pudo actualizar el lugar. Podés reintentar.'),
    });
  }
}
