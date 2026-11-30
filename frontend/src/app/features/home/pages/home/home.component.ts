import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { DeviceCapabilitiesService, OCR_MODULE, PLACE_MODULE, QR_MODULE, VOICE_MODULE } from '../../../../core/device/device-capabilities.service';
import { SettingsService } from '../../../../core/settings/settings.service';
import { ProjectService } from '../../../projects/data-access/project-api.service';
import { ProjectResponse } from '../../../projects/domain/project.models';
import { TaskService } from '../../../tasks/data-access/task-api.service';
import { PLACE_LABELS, classifyIntent } from '../../../tasks/domain/intent-classifier';
import { CreateTaskComponent } from '../../../tasks/pages/task-create/create-task.component';
import { TASK_CATEGORY_LABELS, TaskResponse } from '../../../tasks/domain/task.models';
import { TaskStatusToggleComponent } from '../../../tasks/ui/task-status-toggle.component';
import { SavedTaskPlacesComponent } from '../../../tasks/ui/saved-task-places.component';

interface ListedTask extends TaskResponse {
  projectName: string;
  projectId: number;
}

const dateTime = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });

@Component({
  selector: 'app-home',
  imports: [NgTemplateOutlet, RouterLink, TaskStatusToggleComponent, CreateTaskComponent, SavedTaskPlacesComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:visibilitychange)': 'refreshClock()', '(window:pageshow)': 'refreshClock()' },
})
export class HomeComponent implements OnInit {
  private readonly projectService = inject(ProjectService);
  private readonly taskService = inject(TaskService);
  private readonly preferences = inject(SettingsService);
  private readonly capabilities = inject(DeviceCapabilitiesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly picker = viewChild.required<ElementRef<HTMLDialogElement>>('projectPicker');
  private readonly now = signal(Date.now());
  private projectRequest?: Subscription;

  readonly section: 'home' | 'tasks' | 'reminders' | 'map' = this.route.snapshot.data['section'] ?? 'home';
  readonly error = signal('');
  readonly statusError = signal('');
  readonly loading = signal(true);
  readonly projects = signal<ProjectResponse[]>([]);
  readonly recentTasks = signal<ListedTask[]>([]);
  readonly categories = TASK_CATEGORY_LABELS;
  readonly placeCategory = classifyIntent;
  readonly modules = { voice: VOICE_MODULE, ocr: OCR_MODULE, qr: QR_MODULE };
  readonly captureActions = [
    { route: 'voice', label: 'Dictar tarea', icon: 'mic' },
    { route: 'ocr', label: 'Escanear lista (OCR)', icon: 'camera' },
    { route: 'qr', label: 'Escanear QR', icon: 'qr-code-scan' },
  ] as const;
  readonly pickerAction = signal<'new' | keyof typeof this.modules>('new');
  readonly creatingIn = signal<ProjectResponse | null>(null);
  readonly pickerLoading = signal(false);
  readonly pickerError = signal('');
  readonly selectableProjects = signal<ProjectResponse[] | null>(null);
  readonly chosenProject = signal<number | null>(null);
  readonly projectTasks = signal<ListedTask[]>([]);
  readonly projectLoading = signal(false);
  readonly projectError = signal('');
  readonly placesEnabled = computed(() => this.preferences.loaded()
    && this.capabilities.moduleAvailable(PLACE_MODULE, this.preferences.settings()));

  private readonly visibleTasks = computed(() => this.chosenProject() ? this.projectTasks() : this.recentTasks());
  readonly suggestions = computed(() => {
    if (!this.placesEnabled()) return [];
    return this.visibleTasks().flatMap(task => {
      const intent = task.status !== 'DONE' && !task.placeId ? classifyIntent(task.title) : null;
      return intent ? [{ task, label: PLACE_LABELS[intent.category] }] : [];
    });
  });
  readonly locatedTasks = computed(() => this.visibleTasks().filter(task => task.placeId));
  readonly futureReminders = computed(() => {
    const now = this.now();
    return this.visibleTasks()
      .filter(task => task.status !== 'DONE' && task.reminderAt && Date.parse(task.reminderAt) > now)
      .sort((a, b) => Date.parse(a.reminderAt!) - Date.parse(b.reminderAt!));
  });
  readonly pastReminders = computed(() => {
    const now = this.now();
    return this.visibleTasks()
      .filter(task => task.reminderAt && Date.parse(task.reminderAt) <= now)
      .sort((a, b) => Date.parse(b.reminderAt!) - Date.parse(a.reminderAt!));
  });
  readonly todayTasks = computed(() => {
    const today = new Date(this.now()).toDateString();
    return this.recentTasks().filter(task => new Date(task.createdAt).toDateString() === today);
  });
  readonly otherRecentTasks = computed(() => {
    const today = new Set(this.todayTasks());
    return this.recentTasks().filter(task => !today.has(task));
  });

  constructor() {
    if (this.section !== 'home' && this.section !== 'reminders') return;
    effect(onCleanup => {
      const now = this.now();
      let next = new Date(now).setHours(24, 0, 0, 0);
      for (const task of this.visibleTasks()) {
        const at = Date.parse(task.reminderAt ?? '');
        if (at > now && at < next) next = at;
      }
      const timer = setTimeout(() => this.now.set(Date.now()), Math.max(0, next - Date.now()));
      onCleanup(() => clearTimeout(timer));
    });
  }

  refreshClock(): void {
    if (document.visibilityState !== 'hidden') this.now.set(Date.now());
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    const allProjects = this.section !== 'home';
    forkJoin({
      projects: this.projectService.getProjects(allProjects ? undefined : 3),
      recent: this.section === 'tasks' ? of([]) : this.taskService.getRecentTasks(),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ projects, recent }) => {
        this.projects.set(projects);
        this.recentTasks.set(recent.map(({ task, projectId, projectName }) => ({ ...task, projectId, projectName })));
        if (allProjects) this.selectableProjects.set(projects);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No se pudo cargar esta pantalla. Revisá la conexión y volvé a intentar.');
        this.loading.set(false);
      },
    });
  }

  available(action: keyof typeof this.modules): boolean {
    return this.preferences.loaded() && this.capabilities.moduleAvailable(this.modules[action], this.preferences.settings());
  }

  openPicker(action: 'new' | keyof typeof this.modules): void {
    this.pickerAction.set(action);
    this.picker().nativeElement.showModal();
    if (this.selectableProjects() === null && !this.pickerLoading()) this.loadPickerProjects();
  }

  closePicker(): void {
    this.picker().nativeElement.close();
  }

  createIn(project: ProjectResponse): void {
    this.closePicker();
    this.creatingIn.set(project);
  }

  loadPickerProjects(): void {
    this.pickerLoading.set(true);
    this.pickerError.set('');
    this.projectService.getProjects().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: projects => {
        this.selectableProjects.set(projects);
        this.pickerLoading.set(false);
      },
      error: () => {
        this.pickerError.set('No se pudieron cargar los proyectos.');
        this.pickerLoading.set(false);
      },
    });
  }

  selectProject(value: string): void {
    this.projectRequest?.unsubscribe();
    this.projectError.set('');
    this.projectTasks.set([]);
    this.projectLoading.set(false);
    const id = Number(value);
    this.chosenProject.set(id || null);
    const project = this.projects().find(item => item.id === id);
    if (!project) return;
    this.projectLoading.set(true);
    this.projectRequest = this.taskService.getTasksByProjectId(id)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: tasks => {
          this.projectTasks.set(tasks.map(task => ({ ...task, projectId: id, projectName: project.name })));
          this.projectLoading.set(false);
        },
        error: () => {
          this.projectError.set('No se pudieron cargar las tareas del proyecto.');
          this.projectLoading.set(false);
        },
      });
  }

  updateTask(original: ListedTask, update: TaskResponse): void {
    this.statusError.set('');
    this.recentTasks.update(tasks => tasks.map(task => task === original
      ? { ...update, projectId: original.projectId, projectName: original.projectName }
      : task));
    const completedDelta = Number(update.status === 'DONE') - Number(original.status === 'DONE');
    if (completedDelta !== 0) {
      this.projects.update(projects => projects.map(project => project.id === original.projectId
        ? { ...project, completedTasks: project.completedTasks + completedDelta }
        : project));
    }
  }

  editLink(task: ListedTask): [string, number, string, number, string] {
    return ['/projects', task.projectId, 'tasks', task.id, 'edit'];
  }

  progress(project: ProjectResponse): number {
    return project.totalTasks ? Math.round(project.completedTasks / project.totalTasks * 100) : 0;
  }

  formatDate(value: string): string {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? dateTime.format(date) : '';
  }
}
