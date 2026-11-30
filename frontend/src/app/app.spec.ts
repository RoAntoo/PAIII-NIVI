import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { provideHttpClient } from '@angular/common/http';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { provideIonicAngular } from '@ionic/angular';

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }));

@Component({ template: '' })
class TestPage {}

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([{ path: '', component: TestPage }, { path: 'map', component: TestPage }]),
        provideHttpClient(),
        provideIonicAngular({ animated: false }),
      ]
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the navigation on startup', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.nivi-brand')?.textContent).toContain('NIVI');
    expect(compiled.querySelector('a[href="/projects"]')?.textContent).toContain('Proyectos');
    expect(compiled.querySelector('ion-app ion-content main router-outlet')).not.toBeNull();
    expect(Array.from(compiled.querySelectorAll('nav[aria-label="Navegación principal"] a'))
      .map(link => link.getAttribute('href'))).toEqual(['/', '/tasks', '/reminders', '/map']);
  });

  it('closes the menu without canceling native clicks in the page', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const menu = compiled.querySelector('details')!;
    const control = document.createElement('input');
    control.type = 'checkbox';
    compiled.querySelector('main')!.append(control);
    menu.open = true;

    control.click();

    expect(control.checked).toBe(true);
    expect(menu.open).toBe(false);
  });

  it('lets Android Back cancel the active dialog and returns to Inicio on a separate press', async () => {
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
    const remove = vi.fn().mockResolvedValue(undefined);
    vi.mocked(CapacitorApp.addListener).mockResolvedValue({ remove });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const [event, back] = vi.mocked(CapacitorApp.addListener).mock.lastCall!;
    expect(event).toBe('backButton');

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/map');
    const host = fixture.nativeElement as HTMLElement;
    const dialog = document.createElement('dialog');
    dialog.open = true;
    dialog.close = vi.fn();
    const cancel = vi.fn((event: Event) => {
      event.preventDefault();
      dialog.remove();
    });
    dialog.addEventListener('cancel', cancel);
    host.querySelector('main')!.append(dialog);

    back({ canGoBack: true });
    expect(cancel).toHaveBeenCalledOnce();
    expect(dialog.close).not.toHaveBeenCalled();
    expect(router.url).toBe('/map');

    back({ canGoBack: true });
    await fixture.whenStable();
    expect(router.url).toBe('/');
    const navigate = vi.spyOn(router, 'navigateByUrl');
    back({ canGoBack: false });
    expect(navigate).not.toHaveBeenCalled();

    fixture.destroy();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
  });
});
