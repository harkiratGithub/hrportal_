import { Routes } from '@angular/router';
import { authGuard, guestGuard, homeRedirectGuard, roleGuard } from './core/auth/guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [homeRedirectGuard], children: [] },
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Sign in · PeopleHub',
    loadComponent: () => import('./features/auth/login').then((m) => m.LoginPage),
  },
  {
    path: 'hr',
    canActivate: [authGuard, roleGuard('HR')],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'HR Dashboard · PeopleHub', loadComponent: () => import('./features/hr/hr-dashboard').then((m) => m.HrDashboardPage) },
      { path: 'employees', title: 'Employees · PeopleHub', loadComponent: () => import('./features/hr/employees').then((m) => m.EmployeesPage) },
      { path: 'leaves', title: 'Leave Requests · PeopleHub', loadComponent: () => import('./features/hr/leave-requests').then((m) => m.LeaveRequestsPage) },
      { path: 'attendance', title: 'Attendance · PeopleHub', loadComponent: () => import('./features/hr/attendance').then((m) => m.HrAttendancePage) },
      { path: 'account', title: 'Account · PeopleHub', loadComponent: () => import('./features/account/account').then((m) => m.AccountPage) },
    ],
  },
  {
    path: 'employee',
    canActivate: [authGuard, roleGuard('Employee')],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'My Dashboard · PeopleHub', loadComponent: () => import('./features/employee/emp-dashboard').then((m) => m.EmployeeDashboardPage) },
      { path: 'attendance', title: 'My Attendance · PeopleHub', loadComponent: () => import('./features/employee/my-attendance').then((m) => m.MyAttendancePage) },
      { path: 'leaves', title: 'My Leaves · PeopleHub', loadComponent: () => import('./features/employee/my-leaves').then((m) => m.MyLeavesPage) },
      { path: 'account', title: 'My Profile · PeopleHub', loadComponent: () => import('./features/account/account').then((m) => m.AccountPage) },
    ],
  },
  { path: '**', redirectTo: '' },
];
