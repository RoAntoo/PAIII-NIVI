import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { provideHttpClient } from '@angular/common/http';
import { provideIonicAngular } from '@ionic/angular';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideIonicAngular({ animated: false })]
    }).compileComponents();
  });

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
});
