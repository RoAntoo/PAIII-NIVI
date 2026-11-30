import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { TaskListComponent } from './tasks/pages/task-list/task-list.component';
import { CreateTaskComponent } from './tasks/pages/task-create/create-task.component';
import { UpdateTaskComponent } from './tasks/pages/task-edit/update-task.component';
import { SettingsComponent } from './settings/settings.component';
import { SettingsService, SETTINGS_STORAGE } from '../core/settings/settings.service';
import { DeviceCapabilitiesService } from '../core/device/device-capabilities.service';
import { LocationService } from '../core/device/location.service';
import { environment } from '../../environments/environment';
import { BehaviorSubject } from 'rxjs';
import { ParamMap } from '@angular/router';

describe('mobile base screens', () => {
  let http: HttpTestingController;
  let params: BehaviorSubject<ParamMap>;
  const path = `${environment.apiUrl}/projects/12/tasks`;
  const task = { id: 34, title: 'Comprar tornillos', estimateHours: 1, assignee: null, status: 'TODO' };
  beforeEach(() => {
    localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ projectId: '12', taskId: '34' }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { paramMap: params, snapshot: { paramMap: params.value } } }] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); localStorage.clear(); vi.useRealTimers(); });

  it('clears the editor and cancels old requests when the route reuses it for another task', () => {
    const fixture = TestBed.createComponent(UpdateTaskComponent);
    fixture.detectChanges();
    const first = http.expectOne(path + '/34');
    params.next(convertToParamMap({ projectId: '12', taskId: '35' }));
    expect(first.cancelled).toBe(true);
    http.expectOne(path + '/35').flush({ ...task, id: 35 });
    fixture.componentInstance.onSubmit();
    const save = http.expectOne({ url: path + '/35', method: 'PUT' });
    params.next(convertToParamMap({ projectId: '12', taskId: '36' }));
    expect(save.cancelled).toBe(true);
    expect(fixture.componentInstance.task()).toBeNull();
    expect(fixture.componentInstance.form.controls.title.value).toBeNull();
    http.expectOne(path + '/36').flush({ ...task, id: 36, title: 'Otra tarea' });
  });

  it('reuses the same creation key after status 0 even if the task list is still empty', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CreateTaskComponent);
    fixture.detectChanges();
    vi.useFakeTimers();
    const component = fixture.componentInstance;
    component.form.patchValue({ title: task.title });
    component.selectedPlaceId.set('ChIJ_test');
    component.onSubmit();
    const first = http.expectOne(path);
    const body = first.request.body;
    expect(fixture.nativeElement.querySelector('#estimateHours, #assignee')).toBeNull();
    expect(body).toMatchObject({ estimateHours: 1, assignee: null });
    expect(body.placeId).toBe('ChIJ_test');
    first.error(new ProgressEvent('error'));
    expect(component.errorMessage()).toContain('No pudimos confirmar');
    expect(component.form.disabled).toBe(true);
    const list = TestBed.createComponent(TaskListComponent);
    list.detectChanges();
    http.expectOne(path).flush([]); // Initial request may still be processing on the server.
    component.onSubmit();
    const retry = http.expectOne(path);
    expect(retry.request.body).toEqual(body);
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(navigate).not.toHaveBeenCalled();
    retry.flush({ ...task, clientRequestId: body.clientRequestId });
    vi.advanceTimersByTime(2000);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it.each(['antes', 'después'])('conserva Inicio al cerrar el alta %s de la respuesta', momento => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CreateTaskComponent);
    fixture.componentRef.setInput('projectContext', { id: 12, name: 'Proyecto' });
    fixture.detectChanges();
    vi.useFakeTimers();
    const component = fixture.componentInstance;
    component.form.patchValue({ title: task.title });
    component.onSubmit();
    const request = http.expectOne({ url: path, method: 'POST' });
    if (momento === 'después') request.flush(task);
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    dialog.close = vi.fn();
    const close: HTMLButtonElement = fixture.nativeElement.querySelector('button[aria-label="Cerrar"]');
    close.click();
    if (momento === 'antes') request.flush(task);
    vi.advanceTimersByTime(2000);
    expect(dialog.close).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('cancela la redirección si se abandona el alta después de guardar', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CreateTaskComponent);
    fixture.detectChanges();
    vi.useFakeTimers();
    const component = fixture.componentInstance;
    component.form.patchValue({ title: task.title });
    component.onSubmit();
    http.expectOne({ url: path, method: 'POST' }).flush(task);
    fixture.destroy();
    vi.advanceTimersByTime(2000);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends explicitly touched fields on retry even when reverted to their original values', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(UpdateTaskComponent);
    fixture.detectChanges();
    http.expectOne(`${path}/34`).flush({ ...task, category: 'GENERAL' });
    const component = fixture.componentInstance;
    component.form.patchValue({ status: 'DONE', category: 'COMPRAS' });
    component.form.controls.status.markAsDirty();
    component.form.controls.category.markAsDirty();
    component.onSubmit();
    http.expectOne(`${path}/34`).error(new ProgressEvent('error')); // Server may have committed DONE/COMPRAS.
    component.form.patchValue({ status: 'TODO', category: 'GENERAL' });
    component.onSubmit();
    const retry = http.expectOne(`${path}/34`);
    expect(retry.request.body.status).toBe('TODO');
    expect(retry.request.body.category).toBe('GENERAL');
    expect(navigate).not.toHaveBeenCalled();
    retry.flush({ ...task, category: 'GENERAL' });
    expect(navigate).toHaveBeenCalledOnce();
  });

  it('saves a place immediately and keeps failed removals linked', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(UpdateTaskComponent);
    fixture.detectChanges();
    http.expectOne(`${path}/34`).flush({ ...task, version: 3, placeId: 'ChIJ_test' });
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.onSubmit();
    const first = http.expectOne(`${path}/34`);
    expect(first.request.body).not.toHaveProperty('placeId');
    first.error(new ProgressEvent('error'));
    const remove = () => (fixture.nativeElement.querySelector('.linked-place button:last-of-type') as HTMLButtonElement).click();
    remove();
    const removal = http.expectOne(`${path}/34`);
    expect(removal.request.body).toEqual({ placeId: null });
    expect(removal.request.headers.get('If-Match')).toBe('"3"');
    removal.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.linked-place')).toBeTruthy();
    remove();
    http.expectOne(`${path}/34`).flush({ ...task, version: 4, placeId: null });
    fixture.detectChanges();
    component.placeEditor()!.savePlace('osm-node-42');
    const link = http.expectOne(`${path}/34`);
    expect(link.request.body).toEqual({ placeId: 'osm-node-42' });
    expect(link.request.headers.get('If-Match')).toBe('"4"');
    link.flush({ ...task, version: 5, placeId: 'osm-node-42' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('searches from the draft title and saves the place separately from the edited title', async () => {
    vi.spyOn(TestBed.inject(DeviceCapabilitiesService), 'moduleAvailable').mockReturnValue(true);
    vi.spyOn(TestBed.inject(LocationService), 'locate').mockResolvedValue({ lat: -34.61, lng: -58.41, accuracyMeters: 400 });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await TestBed.inject(SettingsService).ready;

    const fixture = TestBed.createComponent(UpdateTaskComponent);
    const host: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(`${path}/34`).flush({ ...task, version: 3, placeId: 'ChIJ_hardware' });
    fixture.detectChanges();
    const title = host.querySelector<HTMLInputElement>('#title')!;
    title.value = 'Comprar medicamentos';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();

    expect(host.querySelector('.place-suggestion h3')?.textContent).toContain('farmacias');
    expect(host.querySelector('.task-detail h2')?.textContent).toBe(task.title);
    http.expectNone(`${environment.apiUrl}/places/nearby`);
    host.querySelector<HTMLButtonElement>('.linked-place [aria-controls]')!.click();
    const search = await vi.waitFor(() => http.expectOne(`${environment.apiUrl}/places/nearby`));
    expect(search.request.body.category).toBe('PHARMACY');
    search.flush([{ id: 'ChIJ_pharmacy', name: 'Farmacia', lat: -34.61, lng: -58.41, address: null, attributions: [] }]);
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.place-choice')!.click();

    const link = http.expectOne({ url: `${path}/34`, method: 'PUT' });
    expect(link.request.body).toEqual({ placeId: 'ChIJ_pharmacy' });
    expect(link.request.headers.get('If-Match')).toBe('"3"');
    link.flush({ ...task, version: 4, placeId: 'ChIJ_pharmacy' });
    fixture.detectChanges();
    expect(title.value).toBe('Comprar medicamentos');
    expect(host.querySelector('.task-detail h2')?.textContent).toBe(task.title);
    expect(navigate).not.toHaveBeenCalled();

    fixture.componentInstance.onSubmit();
    const save = http.expectOne({ url: `${path}/34`, method: 'PUT' });
    expect(save.request.body).toEqual({ title: 'Comprar medicamentos' });
    expect(save.request.headers.get('If-Match')).toBe('"4"');
    save.flush({ ...task, title: 'Comprar medicamentos', version: 5, placeId: 'ChIJ_pharmacy' });
  });

  it('asks for confirmation before resetting corrupt preferences', async () => {
    const storage = TestBed.inject(SETTINGS_STORAGE);
    vi.spyOn(storage, 'get').mockResolvedValue({ value: '{' });
    const save = vi.spyOn(storage, 'set').mockResolvedValue(undefined);
    const fixture = TestBed.createComponent(SettingsComponent);
    await fixture.componentInstance.preferences.ready;
    fixture.detectChanges();
    const reset = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find(button => button.textContent?.includes('Restablecer ajustes'))!;
    reset.click(); fixture.detectChanges();
    expect(save).not.toHaveBeenCalled();
    (fixture.nativeElement.querySelector('.btn-modal-cancel') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(save).not.toHaveBeenCalled();
    reset.click(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('.btn-modal-confirm') as HTMLButtonElement).click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(save).toHaveBeenCalledOnce();
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(false);
  });

  it('reconciles a task already absent on the server when deletion returns 404', () => {
    const fixture = TestBed.createComponent(TaskListComponent);
    fixture.detectChanges();
    http.expectOne(path).flush([task]);
    const component = fixture.componentInstance;
    component.requestDelete(component.tasks()[0]);
    component.confirmDelete();
    http.expectOne(`${path}/34`).flush(null, { status: 404, statusText: 'Not Found' });
    expect(component.tasks()).toEqual([]);
    expect(component.pendingDelete()).toBeNull();
    expect(component.deleteError()).toBeNull();
    expect(component.isDeleting()).toBe(false);
    component.confirmDelete();
    http.expectNone(request => request.method === 'DELETE');
  });

  it('keeps a closed-project task and its dialog after a 409 deletion response', () => {
    const fixture = TestBed.createComponent(TaskListComponent);
    fixture.detectChanges();
    http.expectOne(path).flush([task]);
    const component = fixture.componentInstance;
    component.requestDelete(component.tasks()[0]);
    component.confirmDelete();
    http.expectOne(`${path}/34`).flush(null, { status: 409, statusText: 'Conflict' });
    expect(component.tasks()).toHaveLength(1);
    expect(component.pendingDelete()).not.toBeNull();
    expect(component.deleteError()).toContain('proyecto cerrado');
  });

  it('warns about an unknown create outcome when a saved task response is lost', () => {
    const fixture = TestBed.createComponent(CreateTaskComponent);
    fixture.detectChanges();
    vi.useFakeTimers();
    const component = fixture.componentInstance;
    component.form.patchValue({ title: task.title });
    component.onSubmit();
    const request = http.expectOne(path);
    // The server commits the task, but its response never reaches the client.
    const serverTasks = [{ ...task, title: request.request.body.title }];
    vi.advanceTimersByTime(15001);
    expect(request.cancelled).toBe(true);
    expect(component.successMessage()).toBeNull();
    expect(component.loading()).toBe(false);
    expect(component.form.controls.title.value).toBe(task.title);
    expect(component.errorMessage()).toContain('No pudimos confirmar si la tarea se guardó');
    expect(component.errorMessage()).toContain('Revisá la lista de tareas antes de reintentar');
    http.expectNone(req => req.method === 'POST');
    const list = TestBed.createComponent(TaskListComponent);
    list.detectChanges();
    http.expectOne(path).flush(serverTasks);
    expect(list.componentInstance.tasks()).toHaveLength(1);
    expect(list.componentInstance.tasks()[0].title).toBe(task.title);
  });

  it.each([
    { status: 'TODO' as const, category: 'GENERAL' as const, expected: {} },
    { status: 'DONE' as const, category: 'GENERAL' as const, expected: { status: 'DONE' } },
    { status: 'TODO' as const, category: 'COMPRAS' as const, expected: { category: 'COMPRAS' } },
    { status: 'DONE' as const, category: 'COMPRAS' as const, expected: { status: 'DONE', category: 'COMPRAS' } },
  ])('sends only changed status/category values: $expected', ({ status, category, expected }) => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(UpdateTaskComponent);
    fixture.detectChanges();
    http.expectOne(`${path}/34`).flush({ ...task, category: 'GENERAL' });
    fixture.componentInstance.form.patchValue({ title: 'Título editado', status, category });
    fixture.componentInstance.onSubmit();
    const request = http.expectOne(`${path}/34`);
    expect(request.request.body).toEqual({ title: 'Título editado', ...expected });
    request.flush({ ...task, title: 'Título editado', status, category });
  });

  it('keeps the task list after a failed deletion and permits a confirmed retry', () => {
    const fixture = TestBed.createComponent(TaskListComponent);
    fixture.detectChanges();
    http.expectOne(path).flush([task]);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.requestDelete(component.tasks()[0]);
    component.cancelDelete();
    http.expectNone(request => request.method === 'DELETE');
    component.requestDelete(component.tasks()[0]);
    component.confirmDelete();
    http.expectOne(`${path}/34`).flush(null, { status: 503, statusText: 'Unavailable' });
    expect(component.tasks()).toHaveLength(1);
    expect(component.pendingDelete()).not.toBeNull();
    expect(component.deleteError()).toContain('intentá de nuevo');
    component.confirmDelete();
    http.expectOne(`${path}/34`).flush(null);
    expect(component.tasks()).toHaveLength(0);
    expect(component.pendingDelete()).toBeNull();
  });

  it('shows a retry action when loading tasks fails and recovers from it', () => {
    const fixture = TestBed.createComponent(TaskListComponent);
    fixture.detectChanges();
    http.expectOne(path).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('.error-card button') as HTMLButtonElement;
    expect(retry.textContent).toContain('Reintentar');
    retry.click();
    http.expectOne(path).flush([task]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Comprar tornillos');
    expect(fixture.componentInstance.error()).toBeNull();
  });

  it('recarga la versión actual de una tarea tras un conflicto al marcarla', () => {
    const fixture = TestBed.createComponent(TaskListComponent);
    fixture.detectChanges();
    http.expectOne(path).flush([{ ...task, version: 1 }]);
    fixture.detectChanges();
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('[role="checkbox"]');
    toggle.click();
    http.expectOne({ url: `${path}/34`, method: 'PUT' }).flush(null, { status: 412, statusText: 'Precondition Failed' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('La tarea cambió');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    const refresh: HTMLButtonElement = fixture.nativeElement.querySelector('.alert button');
    refresh.click();
    http.expectOne(path).flush([{ ...task, status: 'DONE', version: 2 }]);
    fixture.detectChanges();
    const refreshedToggle: HTMLButtonElement = fixture.nativeElement.querySelector('[role="checkbox"]');
    expect(refreshedToggle.getAttribute('aria-checked')).toBe('true');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps create fields after backend failure and blocks blank titles', () => {
    const fixture = TestBed.createComponent(CreateTaskComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.form.patchValue({ title: '  ' });
    component.onSubmit();
    http.expectNone(path);
    component.form.patchValue({ title: 'Comprar tornillos' });
    component.onSubmit();
    http.expectOne(path).flush(null, { status: 503, statusText: 'Unavailable' });
    expect(component.form.controls.title.value).toBe('Comprar tornillos');
    expect(component.loading()).toBe(false);
    expect(component.successMessage()).toBeNull();
    expect(component.errorMessage()).not.toBeNull();
  });

  it('renders six module switches and restores a switch after a storage error', async () => {
    vi.spyOn(TestBed.inject(SETTINGS_STORAGE), 'set').mockRejectedValue(new Error('Storage unavailable'));
    const fixture = TestBed.createComponent(SettingsComponent);
    const preferences = TestBed.inject(SettingsService);
    await preferences.ready;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role=switch]')).toHaveLength(6);
    expect(fixture.nativeElement.querySelector('#enableVoice-status').textContent).toContain('manualmente');
    expect(fixture.nativeElement.querySelector('#enableOcr-status').textContent).toContain('manualmente');
    expect(fixture.nativeElement.querySelector('#enableQr-status').textContent).toContain('manualmente');
    expect(fixture.nativeElement.querySelector('#enablePlaceSuggestions-status').textContent).toContain('Desactivado');
    const voice = fixture.nativeElement.querySelector('#enableVoice') as HTMLInputElement;
    voice.checked = false;
    await fixture.componentInstance.change('enableVoice', { target: voice } as unknown as Event);
    fixture.detectChanges();
    expect(voice.checked).toBe(true);
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('No se pudo guardar');
  });
});
