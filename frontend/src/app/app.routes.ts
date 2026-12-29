import { Routes } from '@angular/router';
import { authGuard } from './core/auth';
import { Shell } from './layout/shell';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.LoginPage), title: 'เข้าสู่ระบบ' },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', loadComponent: () => import('./pages/entry').then((m) => m.EntryPage), title: 'บันทึกรายการ' },
      { path: 'board', loadComponent: () => import('./pages/board').then((m) => m.BoardPage), title: 'ห้อง & คิว' },
      { path: 'close', loadComponent: () => import('./pages/close').then((m) => m.ClosePage), title: 'ปิดยอดวันนี้' },
      {
        path: 'reports',
        canActivate: [authGuard],
        data: { roles: ['owner'] },
        loadComponent: () => import('./pages/dashboard').then((m) => m.DashboardPage),
        title: 'รายงาน',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
