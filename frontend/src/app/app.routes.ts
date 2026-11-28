import { Routes } from '@angular/router';

const home = () => import('./features/home/pages/home/home.component').then(m => m.HomeComponent);

export const routes: Routes = [
 {path: '', pathMatch: 'full', loadComponent: home},
 {path: 'tasks', data: { section: 'tasks' }, loadComponent: home},
 {path: 'reminders', data: { section: 'reminders' }, loadComponent: home},
 {path: 'map', data: { section: 'map' }, loadComponent: home},
 {path: 'projects', loadChildren: () => import('./features/projects/projects.routes').then(m => m.PROJECT_ROUTES)},
 {path: 'settings', loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent)},
 {path: '**', redirectTo: ''},
];
