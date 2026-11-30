import { Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { IonApp, IonContent, IonFooter, IonHeader } from '@ionic/angular';
import { filter, map, startWith } from 'rxjs';
import { SyncStatusComponent } from './core/offline/sync-status.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLinkActive, RouterLink, IonApp, IonHeader, IonContent, IonFooter, SyncStatusComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly content = viewChild(IonContent);
  private readonly main = viewChild<ElementRef<HTMLElement>>('main');
  private readonly menu = viewChild<ElementRef<HTMLDetailsElement>>('menu');
  private readonly menuToggle = viewChild<ElementRef<HTMLElement>>('menuToggle');
  private readonly navigations = this.router.events.pipe(filter(event => event instanceof NavigationEnd));

  readonly section = toSignal(this.navigations.pipe(
    map(event => event.urlAfterRedirects),
    startWith(this.router.url),
    map(url => {
      const path = url.split(/[?#]/, 1)[0];
      if (/^\/projects\/[^/]+\/tasks(?:\/|$)/.test(path) || path === '/tasks') return 'tasks';
      return path.slice(1);
    }),
  ), { initialValue: '' });

  constructor() {
    if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('App')) {
      const backListener = CapacitorApp.addListener('backButton', () => this.goBack());
      inject(DestroyRef).onDestroy(async () => (await backListener).remove());
    }

    this.navigations.pipe(takeUntilDestroyed()).subscribe(event => {
      const fragment = this.router.parseUrl(event.urlAfterRedirects).fragment;
      if (fragment) {
        afterNextRender(() => {
          const target = this.main()?.nativeElement.querySelector<HTMLElement>('#' + CSS.escape(fragment));
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'start' });
        }, { injector: this.injector });
        return;
      }
      void this.content()?.scrollToTop(0);
      // El diálogo se encarga de su propio foco al abrir el alta.
      if (!event.urlAfterRedirects.endsWith('/tasks/new')) this.main()?.nativeElement.focus({ preventScroll: true });
    });
  }

  closeMenu(menu: HTMLDetailsElement): void {
    menu.open = false;
  }

  private goBack(): void {
    const dialog = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(
      'dialog[open], [role="dialog"][aria-modal="true"]',
    )).at(-1);
    if (dialog) {
      // Reuse the dialog's cancel behavior, including forms that close and navigate themselves.
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true })) && dialog instanceof HTMLDialogElement) {
        dialog.close();
      }
      return;
    }

    const menu = this.menu()?.nativeElement;
    if (menu?.open) {
      this.closeMenu(menu);
      this.menuToggle()?.nativeElement.focus();
      return;
    }

    if (this.router.url !== '/') void this.router.navigateByUrl('/', { replaceUrl: true });
  }
}
