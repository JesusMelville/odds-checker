import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('../pages/dashboard-page/dashboard-page.component')
      .then(m => m.DashboardPageComponent)
  },
  {
    path: 'analisis',
    loadComponent: () => import('../pages/analisis-page/analisis-page.component')
      .then(m => m.AnalisisPageComponent)
  },
  {
    path: 'historial',
    loadComponent: () => import('../pages/historial-page/historial-page.component')
      .then(m => m.HistorialPageComponent)
  },
  { path: '**', redirectTo: '' }
];