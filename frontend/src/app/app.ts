import { Component, ElementRef, Injector, afterNextRender, inject, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly content = viewChild(IonContent);
  private readonly main = viewChild<ElementRef<HTMLElement>>('main');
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
}
