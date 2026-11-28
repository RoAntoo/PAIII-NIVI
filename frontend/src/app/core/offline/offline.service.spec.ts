import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ProjectService } from '../../features/projects/data-access/project-api.service';
import { TaskService } from '../../features/tasks/data-access/task-api.service';
import { TaskDto } from '../../features/tasks/domain/task.models';
import { ReminderService } from '../device/reminder.service';
import { DEFAULT_SETTINGS, SettingsService } from '../settings/settings.service';
import { LocalData } from './local-data';
import { offlineInterceptor } from './offline.interceptor';
import { OfflineService } from './offline.service';
import { emptyQueue, visibleTasks } from './task-queue';

describe('offline task operations', () => {
  const url = `${environment.apiUrl}/projects/2/tasks`;
  const payload = {
    id: null, title: 'Comprar clavos', status: 'TODO', estimateHours: 1, assignee: null,
    source: 'OCR', category: 'COMPRAS', clientRequestId: '7f945b21-6941-4c77-bdea-85557dae27cf',
  } as const;
  const saved = { ...payload, id: 7, version: 0, projectId: 2, createdAt: '2026-01-01T12:00:00Z', finishedAt: null };
  let connected: boolean;
  let tasks: TaskService;
  let offline: OfflineService;
  let http: HttpTestingController;
  const settings = signal({ ...DEFAULT_SETTINGS, enableOfflineMode: true });

  beforeEach(() => {
    connected = true;
    settings.set({ ...DEFAULT_SETTINGS, enableOfflineMode: true });
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => connected);
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([offlineInterceptor])), provideHttpClientTesting(),
      { provide: SettingsService, useValue: { loaded: signal(true), settings } },
      { provide: ReminderService, useValue: { observe: async () => {} } },
    ] });
    tasks = TestBed.inject(TaskService);
    offline = TestBed.inject(OfflineService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function download(rows: TaskDto[]): Promise<void> {
    const read = firstValueFrom(tasks.getTasksByProjectId(2));
    const request = await vi.waitFor(() => http.expectOne({ url, method: 'GET' }));
    request.flush(rows);
    await read;
  }

  it('hydrates a missing task before accepting an edit, using the original version', async () => {
    const result = firstValueFrom(tasks.updateTask(2, 7, { title: 'Editar' }, 0));
    (await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'GET' }))).flush(saved);
    expect(await result).toMatchObject({ syncState: 'pending' });
    const write = await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'PUT' }));
    expect(write.request.headers.get('If-Match')).toBe('"0"');
    write.flush({ ...saved, title: 'Editar', version: 1 });
    await offline.sync();
  });

  it('rejects a stale version even when it needs to fetch the task', async () => {
    const result = firstValueFrom(tasks.deleteTask(2, 7, 0));
    const check = expect(result).rejects.toMatchObject({ status: 412 });
    (await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'GET' }))).flush({ ...saved, version: 1 });
    await check;
    http.expectNone({ url: url + '/7', method: 'DELETE' });
  });

  it('ignores a GET sent before a confirmed deletion', async () => {
    await download([saved]);
    const detail = firstValueFrom(tasks.getTask(2, 7));
    const check = expect(detail).rejects.toMatchObject({ status: 404 });
    const old = await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'GET' }));
    await firstValueFrom(tasks.deleteTask(2, 7, 0));
    (await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'DELETE' }))).flush(null);
    await offline.sync();
    old.flush(saved);
    await check;
  });

  it('keeps the newest cached version when a delayed GET returns older data', async () => {
    const oldRead = firstValueFrom(tasks.getTask(2, 7));
    const old = await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'GET' }));
    await download([{ ...saved, title: 'Última versión', version: 2 }]);
    old.flush(saved);
    expect(await oldRead).toMatchObject({ version: 2, title: 'Última versión' });
  });

  it('does not cache a delayed response after offline mode is disabled', async () => {
    const read = firstValueFrom(tasks.getTask(2, 7));
    const check = expect(read).rejects.toThrow('El modo sin conexión se desactivó');
    const old = await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'GET' }));
    settings.set({ ...DEFAULT_SETTINGS, enableOfflineMode: false });
    old.flush(saved);
    await check;
    settings.set({ ...DEFAULT_SETTINGS, enableOfflineMode: true });
    connected = false;
    await expect(firstValueFrom(tasks.getTask(2, 7))).rejects.toThrow('todavía no está guardada');
  });

  it('lists a server-side replay as one provisional task and rejects its key in a different project', async () => {
    await download([]);
    connected = false;
    const local = await firstValueFrom(tasks.createTask(2, payload));
    await expect(firstValueFrom(tasks.createTask(3, payload))).rejects.toMatchObject({ status: 409 });
    connected = true;
    const read = firstValueFrom(tasks.getTasksByProjectId(2));
    (await vi.waitFor(() => http.expectOne({ url, method: 'GET' }))).flush([saved, { ...saved, id: 8, clientRequestId: 'another-key' }]);
    expect((await read).map(task => task.id).sort()).toEqual([local.id, 8].sort());
  });

  it('persists a local creation, edit and completion across another IndexedDB connection and syncs in order', async () => {
    await download([]);
    connected = false;
    const local = await firstValueFrom(tasks.createTask(2, payload));
    expect(local.id).toBeLessThan(0);
    await firstValueFrom(tasks.updateTask(2, local.id, { title: 'Comprar tornillos', status: 'DONE' }));
    http.expectNone(url);
    const reopened = new LocalData();
    const restored = await reopened.read(`tasks:${reopened.scope}`, emptyQueue, queue => ({
      pending: queue.pending.length, tasks: visibleTasks(queue, 2),
    }));
    expect(restored.pending).toBe(2);
    expect(restored.tasks[0]).toMatchObject({ title: 'Comprar tornillos', status: 'DONE', syncState: 'pending' });

    connected = true;
    const sync = offline.sync();
    const create = await vi.waitFor(() => http.expectOne({ url, method: 'POST' }));
    expect(create.request.body).toMatchObject({ source: 'OCR', category: 'COMPRAS', clientRequestId: payload.clientRequestId });
    create.flush(saved);
    const edit = await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'PUT' }));
    expect(edit.request.headers.get('If-Match')).toBe('"0"');
    edit.flush({ ...saved, ...edit.request.body, version: 1 });
    await sync;
    connected = false;
    expect(await firstValueFrom(tasks.getTasksByProjectId(2))).toEqual([
      expect.objectContaining({ id: 7, version: 1, title: 'Comprar tornillos', source: 'OCR', category: 'COMPRAS' }),
    ]);
  });

  it('reopens a previously saved queue after clearing the old access data', async () => {
    const legacyScope = `nivi.device-account:${environment.apiUrl}`;
    const legacyQueue = `tasks:${environment.apiUrl}:previous-user`;
    const storage = TestBed.inject(LocalData);
    await storage.change(legacyQueue, emptyQueue, queue => { queue.projectsLoaded[2] = true; });
    localStorage.setItem(legacyScope, 'previous-user');
    sessionStorage.setItem('nivi.session', 'old access data');
    try {
      const reopened = new LocalData();
      expect(sessionStorage.getItem('nivi.session')).toBeNull();
      expect(await reopened.read(`tasks:${reopened.scope}`, emptyQueue, queue => queue.projectsLoaded[2])).toBe(true);
    } finally {
      localStorage.removeItem(legacyScope);
      sessionStorage.removeItem('nivi.session');
    }
  });

  it('reuses the creation key after a server failure and keeps a deleted task hidden after replay', async () => {
    await download([]);
    connected = false;
    const local = await firstValueFrom(tasks.createTask(2, payload));
    await firstValueFrom(tasks.deleteTask(2, local.id));
    expect(await firstValueFrom(tasks.getTasksByProjectId(2))).toEqual([]);
    connected = true;
    const first = offline.sync();
    const failed = await vi.waitFor(() => http.expectOne({ url, method: 'POST' }));
    failed.flush({}, { status: 500, statusText: 'Unknown outcome' });
    await first;
    const retry = offline.retry();
    const replay = await vi.waitFor(() => http.expectOne({ url, method: 'POST' }));
    expect(replay.request.body).toEqual(failed.request.body);
    replay.flush(saved);
    const deletion = await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'DELETE' }));
    deletion.flush(null, { status: 404, statusText: 'Already deleted' });
    await retry;
    connected = false;
    expect(await firstValueFrom(tasks.getTasksByProjectId(2))).toEqual([]);
  });

  it('opens the offline home using downloaded projects and tasks', async () => {
    const projects = TestBed.inject(ProjectService);
    const loaded = firstValueFrom(projects.getProjects());
    const projectUrl = `${environment.apiUrl}/projects`;
    const request = await vi.waitFor(() => http.expectOne(projectUrl));
    const project = { id: 2, name: 'Proyecto descargado', status: 'ACTIVE', totalTasks: 1, completedTasks: 0 };
    request.flush([project]);
    await loaded;
    await download([saved]);
    connected = false;
    expect(await firstValueFrom(projects.getProjects(3))).toEqual([project]);
    expect(await firstValueFrom(tasks.getRecentTasks())).toEqual([
      { task: saved, projectId: 2, projectName: project.name },
    ]);
    await firstValueFrom(tasks.updateTask(2, saved.id, { status: 'DONE' }, 0));
    expect(await firstValueFrom(projects.getProjects(3))).toEqual([{ ...project, completedTasks: 1 }]);
    http.expectNone(projectUrl + '/recent-tasks');
  });

  it('keeps a new recent task offline after downloading an older project list', async () => {
    const projectUrl = `${environment.apiUrl}/projects`;
    const recentUrl = projectUrl + '/recent-tasks';
    const projects = firstValueFrom(TestBed.inject(ProjectService).getProjects());
    (await vi.waitFor(() => http.expectOne(projectUrl))).flush([{ id: 2, name: 'Proyecto' }]);
    await projects;
    await download([saved]);

    const newTask = { ...saved, id: 8, title: 'Nueva tarea', clientRequestId: null, createdAt: '2026-01-02T12:00:00Z' };
    const recent = firstValueFrom(tasks.getRecentTasks());
    const rows = [newTask, saved].map(task => ({ task, projectId: 2, projectName: 'Proyecto' }));
    (await vi.waitFor(() => http.expectOne(recentUrl))).flush(rows);
    await recent;

    connected = false;
    expect(await firstValueFrom(tasks.getRecentTasks())).toEqual(rows);
    expect((await firstValueFrom(tasks.getTasksByProjectId(2))).map(task => task.id)).toEqual([7, 8]);
    http.expectNone(recentUrl);
    http.expectNone(url);

    connected = true;
    await download([saved]);
    connected = false;
    expect(await firstValueFrom(tasks.getRecentTasks())).toEqual([rows[1]]);
  });

  it('applies local edits and deletions to recent tasks without a cached project list', async () => {
    const projectUrl = `${environment.apiUrl}/projects`;
    const recentUrl = projectUrl + '/recent-tasks';
    const recent = firstValueFrom(tasks.getRecentTasks());
    (await vi.waitFor(() => http.expectOne(recentUrl))).flush([
      { task: saved, projectId: 2, projectName: 'Proyecto de recientes' },
      {
        task: { ...saved, id: 8, projectId: 3, clientRequestId: null },
        projectId: 3, projectName: 'Otro proyecto',
      },
    ]);
    await recent;

    connected = false;
    await firstValueFrom(tasks.updateTask(2, saved.id, { title: 'Edición local' }, saved.version));
    await firstValueFrom(tasks.deleteTask(3, 8, saved.version));

    expect(await firstValueFrom(tasks.getRecentTasks())).toEqual([
      {
        task: { ...saved, title: 'Edición local', syncState: 'pending' },
        projectId: 2, projectName: 'Proyecto de recientes',
      },
    ]);
    http.expectNone(projectUrl);
    http.expectNone(recentUrl);
  });

  it('hides confirmed deletions from cached recent tasks even when the project task list was never downloaded', async () => {
    const projectUrl = `${environment.apiUrl}/projects`;
    const recentUrl = projectUrl + '/recent-tasks';
    const projects = firstValueFrom(TestBed.inject(ProjectService).getProjects());
    (await vi.waitFor(() => http.expectOne(projectUrl))).flush([{ id: 2, name: 'Proyecto' }]);
    await projects;

    const kept = {
      task: { ...saved, id: 8, title: 'Conservar', clientRequestId: null }, projectId: 2, projectName: 'Proyecto',
    };
    const recent = firstValueFrom(tasks.getRecentTasks());
    (await vi.waitFor(() => http.expectOne(recentUrl))).flush([
      { task: saved, projectId: 2, projectName: 'Proyecto' }, kept,
    ]);
    await recent;

    await firstValueFrom(tasks.deleteTask(2, saved.id, saved.version));
    const detailUrl = url + '/' + saved.id;
    http.expectNone({ url: detailUrl, method: 'GET' });
    (await vi.waitFor(() => http.expectOne({ url: detailUrl, method: 'DELETE' }))).flush(null);
    await offline.sync();

    connected = false;
    expect(await firstValueFrom(tasks.getRecentTasks())).toEqual([kept]);
    http.expectNone(recentUrl);
  });

  it.each([[400, 'error'], [401, 'error'], [412, 'conflict']] as const)('keeps an HTTP %s result visible as %s', async (status, state) => {
    await download([saved]);
    connected = false;
    await firstValueFrom(tasks.updateTask(2, 7, { title: 'Edición local' }, 0));
    connected = true;
    const sync = offline.sync();
    const edit = await vi.waitFor(() => http.expectOne({ url: url + '/7', method: 'PUT' }));
    edit.flush({}, { status, statusText: 'Rejected' });
    await sync;
    await offline.refresh();
    expect(offline.summary()[0]?.status).toBe(state);
    connected = false;
    expect(await firstValueFrom(tasks.getTasksByProjectId(2))).toEqual([
      expect.objectContaining({ title: 'Edición local', syncState: state }),
    ]);
    http.expectNone(url + '/7');
  });
});
