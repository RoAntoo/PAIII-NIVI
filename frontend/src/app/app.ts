import { Component } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { IonApp, IonHeader, IonToolbar, IonContent } from '@ionic/angular';
import { SyncStatusComponent } from './core/offline/sync-status.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLinkActive, RouterLink, IonApp, IonHeader, IonToolbar, IonContent, SyncStatusComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
