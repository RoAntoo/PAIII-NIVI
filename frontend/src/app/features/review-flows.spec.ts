import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ProjectCreateComponent } from './projects/pages/project-create/project-create.component';
import { UpdateTaskComponent } from './tasks/pages/task-edit/update-task.component';
import { ProjectListComponent } from './projects/pages/project-list/project-list.component';
import { HomeComponent } from './home/pages/home/home.component';
import { appConfig } from '../app.config';
import { environment } from '../../environments/environment';
import { of } from 'rxjs';

const api = environment.apiUrl;
const project = { id: 12, name: 'Proyecto', startDate: '2099-01-01', endDate: '2099-02-01',
  status: 'ACTIVE', totalTasks: 3, completedTasks: 2 };

describe('project and task flows', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    const params = convertToParamMap({ projectId: '12', taskId: '34' });
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { paramMap: of(params), snapshot: { paramMap: params, data: {} } } }] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); });

  it('blocks blank names and long descriptions before sending a request', () => {
    const fixture = TestBed.createComponent(ProjectCreateComponent);
    const component = fixture.componentInstance;
    component.projectForm.patchValue({ name: '   ', startDate: '2099-01-01', endDate: '2099-02-01' });
    component.onSubmit(); expect(component.projectForm.invalid).toBe(true);
    component.projectForm.patchValue({ name: 'Project', description: 'x'.repeat(256) });
    component.onSubmit(); expect(component.projectForm.invalid).toBe(true);
    http.expectNone(`${api}/projects`);
  });

  it('shows validation errors from the server without clearing project fields', () => {
    const component = TestBed.createComponent(ProjectCreateComponent).componentInstance;
    component.projectForm.patchValue({ name: 'Project', startDate: '2099-01-01', endDate: '2099-02-01' });
    component.onSubmit();
    http.expectOne(`${api}/projects`).flush({ message: 'Project description is invalid' }, { status: 400, statusText: 'Bad Request' });
    expect(component.error()).toBe('Project description is invalid');
    expect(component.projectForm.controls.name.value).toBe('Project');
    expect(component.loading()).toBe(false);
    component.onSubmit();
    http.expectOne(`${api}/projects`).flush({ code: 'BUSINESS_RULE', message: 'End date must be today or later' }, { status: 409, statusText: 'Conflict' });
    expect(component.error()).toBe('End date must be today or later');
    component.onSubmit();
    http.expectOne(`${api}/projects`).flush({ code: 'DUPLICATE_RESOURCE', message: 'Duplicate name' }, { status: 409, statusText: 'Conflict' });
    expect(component.error()).toContain('El nombre del proyecto ya existe');
  });

  it('edits visible task fields without overwriting legacy values and preserves the title after a failed save', () => {
    const fixture = TestBed.createComponent(UpdateTaskComponent); fixture.detectChanges();
    http.expectOne(`${api}/projects/12/tasks/34`).flush({ id: 34, title: 'Original', estimateHours: 2, assignee: 'Ana', status: 'TODO' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#estimateHours, #assignee')).toBeNull();
    const component = fixture.componentInstance;
    component.form.patchValue({ title: 'Changed' }); component.onSubmit();
    const save = http.expectOne(`${api}/projects/12/tasks/34`);
    expect(save.request.method).toBe('PUT'); expect(save.request.body).toEqual({ title: 'Changed' });
    save.flush({ message: 'Cannot modify a task in a CLOSED project' }, { status: 409, statusText: 'Conflict' });
    expect(component.form.controls.title.value).toBe('Changed');
    expect(component.isSaving()).toBe(false);
    expect(component.errorMessage()).toContain('CLOSED');
  });

  it('cancels deletion without a request and refreshes the list after confirmation', async () => {
    const fixture = TestBed.createComponent(ProjectListComponent); fixture.detectChanges();
    http.expectOne(`${api}/projects`).flush([project]); fixture.detectChanges();
    const component = fixture.componentInstance;
    component.deleteProject(12, 'Proyecto'); fixture.detectChanges();
    (fixture.nativeElement.querySelector('.btn-modal-cancel') as HTMLButtonElement).click(); fixture.detectChanges();
    http.expectNone(request => request.method === 'DELETE');
    expect(component.projects().length).toBe(1);
    component.deleteProject(12, 'Proyecto'); fixture.detectChanges();
    (fixture.nativeElement.querySelector('.btn-modal-confirm') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(component.isDeleting()).toBe(true);
    http.expectOne(`${api}/projects/12`).flush(null);
    http.expectOne(`${api}/projects`).flush([]); fixture.detectChanges();
    expect(component.projects()).toEqual([]);
    expect(fixture.nativeElement.querySelector('[role=dialog]')).toBeNull();
    await fixture.whenStable();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#statusFilter'));
  });

  it('requests only three projects and renders actual task progress', () => {
    const fixture = TestBed.createComponent(HomeComponent); fixture.detectChanges();
    http.expectOne(`${api}/projects?limit=3`).flush([project]);
    http.expectOne(`${api}/projects/recent-tasks`).flush([]); fixture.detectChanges();
    const progress: HTMLProgressElement = fixture.nativeElement.querySelector('progress');
    expect(progress.value).toBe(67);
    expect(fixture.nativeElement.textContent).toContain('2 de 3 tareas completadas');
    expect(fixture.componentInstance.progress({ ...project, status: 'ACTIVE', totalTasks: 0, completedTasks: 0 })).toBe(0);
  });

  it('actualiza el progreso de Inicio al marcar y desmarcar una tarea', () => {
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    http.expectOne(`${api}/projects?limit=3`).flush([project]);
    const task = { id: 34, title: 'Tarea', status: 'TODO', createdAt: new Date().toISOString() };
    http.expectOne(`${api}/projects/recent-tasks`).flush([{ task, projectId: project.id, projectName: project.name }]);
    fixture.detectChanges();

    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('[role="checkbox"]');
    const progress: HTMLProgressElement = fixture.nativeElement.querySelector('progress');
    const taskUrl = `${api}/projects/12/tasks/34`;
    toggle.click();
    http.expectOne({ url: taskUrl, method: 'PUT' }).flush({ ...task, status: 'DONE' });
    fixture.detectChanges();
    expect(progress.value).toBe(100);

    toggle.click();
    http.expectOne({ url: taskUrl, method: 'PUT' }).flush(task);
    fixture.detectChanges();
    expect(progress.value).toBe(67);
  });

  it('actualiza los recordatorios al vencer y las tareas de hoy a medianoche', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const beforeMidnight = new Date(2026, 10, 28, 23, 59, 58);
    vi.setSystemTime(beforeMidnight);
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    http.expectOne(`${api}/projects?limit=3`).flush([project]);
    const task = { id: 34, title: 'Tarea', status: 'TODO', createdAt: beforeMidnight.toISOString(),
      reminderAt: new Date(beforeMidnight.getTime() + 1000).toISOString() };
    http.expectOne(`${api}/projects/recent-tasks`).flush([{ task, projectId: project.id, projectName: project.name }]);
    fixture.detectChanges();
    const home = fixture.componentInstance;
    expect(home.futureReminders()).toHaveLength(1);
    expect(home.todayTasks()).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(home.futureReminders()).toHaveLength(0);
    expect(home.pastReminders()).toHaveLength(1);
    expect(home.todayTasks()).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(home.todayTasks()).toHaveLength(0);
    expect(home.otherRecentTasks()).toHaveLength(1);
  });

  it('actualiza el reloj al volver a la página y cancela el temporizador al salir', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const beforeMidnight = new Date(2026, 10, 28, 23, 59, 58);
    vi.setSystemTime(beforeMidnight);
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    http.expectOne(`${api}/projects?limit=3`).flush([project]);
    const task = { id: 34, title: 'Tarea', status: 'TODO', createdAt: new Date(2026, 10, 29).toISOString(),
      reminderAt: new Date(2026, 10, 29, 0, 0, 5).toISOString() };
    http.expectOne(`${api}/projects/recent-tasks`).flush([{ task, projectId: project.id, projectName: project.name }]);
    fixture.detectChanges();
    const home = fixture.componentInstance;
    expect(home.todayTasks()).toHaveLength(0);

    vi.setSystemTime(new Date(2026, 10, 29, 0, 0, 3));
    window.dispatchEvent(new Event('pageshow'));
    fixture.detectChanges();
    expect(home.todayTasks()).toHaveLength(1);

    fixture.destroy();
    vi.advanceTimersByTime(2000);
    expect(home.futureReminders()).toHaveLength(1);
  });
});

describe('startup route', () => {
  it('opens Home and loads server data without credentials', async () => {
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/', HomeComponent);
    const http = TestBed.inject(HttpTestingController);
    const projects = http.expectOne(`${api}/projects?limit=3`);
    expect(projects.request.headers.has('Authorization')).toBe(false);
    projects.flush([project]);
    http.expectOne(`${api}/projects/recent-tasks`).flush([]);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(project.name);
    http.verify();
  });
});
