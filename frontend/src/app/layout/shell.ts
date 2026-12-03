import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { ConfirmService } from '../core/toast.service';

interface NavItem {
  path: string;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell" [class.nav-open]="navOpen()">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">P</span> PeopleHub</div>
        <div class="role-chip" [class.role-chip--hr]="isHr()">{{ isHr() ? 'HR Admin Portal' : 'Employee Portal' }}</div>
        <nav>
          @for (item of nav(); track item.path) {
            <a [routerLink]="item.path" routerLinkActive="active" (click)="navOpen.set(false)">
              <span class="nav-icon" aria-hidden="true">{{ item.icon }}</span>{{ item.label }}
            </a>
          }
        </nav>
        <button type="button" class="logout-btn" (click)="logout()">
          <span aria-hidden="true">⎋</span> Log out
        </button>
      </aside>
      <div class="scrim" (click)="navOpen.set(false)"></div>

      <div class="main">
        <header class="topbar">
          <button type="button" class="icon-btn menu-btn" (click)="navOpen.set(!navOpen())" aria-label="Toggle menu">☰</button>
          <div class="topbar-spacer"></div>
          <div class="user">
            <div class="avatar">{{ initials() }}</div>
            <div class="user-meta">
              <strong>{{ auth.user()?.displayName }}</strong>
              <span class="muted">{{ auth.user()?.loginId }} · {{ auth.role() }}</span>
            </div>
          </div>
          <button type="button" class="btn btn--ghost btn--sm" (click)="logout()">Log out</button>
        </header>
        <main class="content"><router-outlet /></main>
      </div>
    </div>
  `,
})
export class Shell {
  protected readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  protected readonly navOpen = signal(false);
  protected readonly isHr = computed(() => this.auth.role() === 'HR');

  protected readonly nav = computed<NavItem[]>(() =>
    this.isHr()
      ? [
          { path: '/hr/dashboard', label: 'Dashboard', icon: '▦' },
          { path: '/hr/employees', label: 'Employees', icon: '👥' },
          { path: '/hr/leaves', label: 'Leave Requests', icon: '🗓' },
          { path: '/hr/attendance', label: 'Attendance', icon: '⏱' },
          { path: '/hr/account', label: 'Account', icon: '⚙' },
        ]
      : [
          { path: '/employee/dashboard', label: 'Overview', icon: '▦' },
          { path: '/employee/attendance', label: 'My Attendance', icon: '⏱' },
          { path: '/employee/leaves', label: 'My Leaves', icon: '🗓' },
          { path: '/employee/account', label: 'My Profile', icon: '👤' },
        ],
  );

  protected readonly initials = computed(() =>
    (this.auth.user()?.displayName ?? '?')
      .split(' ')
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase(),
  );

  protected async logout(): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Log out?',
      message: 'You will need to sign in again to access the portal.',
      confirmText: 'Log out',
      tone: 'danger',
    });
    if (ok) this.auth.logout();
  }
}
