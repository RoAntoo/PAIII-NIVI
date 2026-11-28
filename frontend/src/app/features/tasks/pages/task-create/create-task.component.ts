import { Component, ChangeDetectionStrategy, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, OnInit, viewChild } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TaskService } from '../../data-access/task-api.service';
import { TaskRequest, TaskStatus, TaskCategory } from '../../domain/task.models';
import { TimeoutError } from 'rxjs';
import { TaskPlacesComponent } from '../task-places/task-places.component';
import { TaskReminderComponent } from '../task-reminder/task-reminder.component';
import { TaskCategoriesComponent } from '../../ui/task-categories.component';
import { DeviceCapabilitiesService, OCR_MODULE, VOICE_MODULE } from '../../../../core/device/device-capabilities.service';
import { SettingsService } from '../../../../core/settings/settings.service';

@Component({
  selector: 'app-create-task',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TaskPlacesComponent, TaskReminderComponent, TaskCategoriesComponent],
  templateUrl: './create-task.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './create-task.component.css'
})
export class CreateTaskComponent implements OnInit {
  private fb = inject(FormBuilder);
  private taskService = inject(TaskService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private preferences = inject(SettingsService);
  private capabilities = inject(DeviceCapabilitiesService);
  private readonly destroyRef = inject(DestroyRef);
  private sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  readonly projectContext = input<{ id: number; name: string }>();
  readonly dismissed = output<void>();
  projectId!: number;
  readonly canDictate = computed(() => this.preferences.loaded()
    && this.capabilities.moduleAvailable(VOICE_MODULE, this.preferences.settings()));
  readonly canScanPhoto = computed(() => this.preferences.loaded()
    && this.capabilities.moduleAvailable(OCR_MODULE, this.preferences.settings()));
  loading = signal(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);
  readonly unknownOutcome = signal(false);
  readonly selectedPlaceId = signal<string | null>(null);
  readonly reminderAt = signal<string | null>(null);
  readonly reminder = viewChild(TaskReminderComponent);
  private pendingRequest: TaskRequest | null = null;
  private discarded = false;
  private redirectTimer?: ReturnType<typeof setTimeout>;

  form = this.fb.group({
    title: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    estimateHours: [null as number | null, [Validators.required, Validators.min(1), Validators.max(2147483647), Validators.pattern(/^[1-9]\d*$/)]],
    assignee: ['', Validators.maxLength(255)],
    status: ['TODO', Validators.required],
    category: ['GENERAL' as TaskCategory, Validators.required],
  });

  constructor() {
    afterNextRender(() => this.sheet().nativeElement.showModal());
    this.destroyRef.onDestroy(() => this.cancelRedirect());
  }

  cancel(event: Event): void {
    event.preventDefault();
    this.close();
  }

  close(): void {
    this.cancelRedirect();
    this.sheet().nativeElement.close();
    if (this.projectContext()) {
      this.dismissed.emit();
    } else {
      void this.router.navigate(['/projects', this.projectId, 'tasks']);
    }
  }

  private cancelRedirect(): void {
    this.discarded = true;
    clearTimeout(this.redirectTimer);
  }

  /** Reads the parent project identifier from the active route. */
  ngOnInit(): void {
    this.projectId = this.projectContext()?.id ?? Number(this.route.snapshot.paramMap.get('projectId'));
  }

  /** Validates and creates a task, treating a timeout as an unknown server outcome. */
  onSubmit(): void {
    this.form.markAllAsTouched();
    if (this.discarded || this.loading() || this.form.invalid || this.successMessage() || this.reminder()?.checking()) return;

    this.loading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.pendingRequest ??= {
        id: null,
        title: this.form.value.title!.trim(),
        estimateHours: this.form.value.estimateHours!,
        assignee: this.form.value.assignee?.trim() || null,
        status: this.form.value.status as TaskStatus,
        category: this.form.value.category!,
        source: 'MANUAL',
        clientRequestId: crypto.randomUUID(),
        ...(this.selectedPlaceId() ? { placeId: this.selectedPlaceId() } : {}),
        ...(this.reminderAt() ? { reminderAt: this.reminderAt() } : {}),
      };
    this.form.disable();
    this.taskService
      .createTask(this.projectId, this.pendingRequest)
      .subscribe({
        next: task => {
          if (this.discarded) return;
          this.unknownOutcome.set(false);
          this.pendingRequest = null;
          this.selectedPlaceId.set(null);
          this.reminderAt.set(null);
          this.loading.set(false);
          this.successMessage.set(task.syncState ? 'Tarea guardada en el dispositivo. Pendiente de sincronizar.'
            : 'Tarea creada exitosamente. Redirigiendo...');
          this.form.reset({ status: 'TODO', category: 'GENERAL' });
          this.redirectTimer = setTimeout(() => {
            this.router.navigate(['/projects', this.projectId, 'tasks']);
          }, 2000);
        },
        error: (err) => {
          if (this.discarded) return;
          this.loading.set(false);
          if (err instanceof TimeoutError || err.status === 0 || err.status >= 500) {
            this.unknownOutcome.set(true);
            this.errorMessage.set('No pudimos confirmar si la tarea se guardó. Revisá la lista de tareas antes de reintentar. El reintento comprobará la misma solicitud sin duplicarla, aunque aún no aparezca en la lista.');
          } else if (err.status === 409) {
            this.unknownOutcome.set(false);
            this.pendingRequest = null;
            this.form.enable();
            this.errorMessage.set(err.error?.code === 'CREATION_KEY_CONFLICT' ? err.error.message
              : 'No se pueden agregar tareas a un proyecto cerrado.');
          } else if (err.status === 404) {
            this.unknownOutcome.set(false);
            this.pendingRequest = null;
            this.form.enable();
            this.errorMessage.set('El proyecto no existe.');
          } else {
            this.unknownOutcome.set(false);
            this.pendingRequest = null;
            this.form.enable();
            this.errorMessage.set('Error al crear la tarea. Revisá los datos e intentá de nuevo.');
          }
        },
      });
  }
}
