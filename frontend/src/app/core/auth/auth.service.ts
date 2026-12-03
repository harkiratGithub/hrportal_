import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_URL } from '../api';
import { LoginResponse, Role, UserInfo } from '../models';

interface Session {
  token: string;
  expiresAtUtc: string;
  user: UserInfo;
}

const STORAGE_KEY = 'hrapp.session';

/**
 * Holds the JWT session in a signal (and sessionStorage so a refresh keeps you logged in,
 * but closing the tab logs you out). Schedules an automatic logout when the token expires.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(this.restore());
  private expiryTimer?: ReturnType<typeof setTimeout>;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly role = computed(() => this.user()?.role ?? null);
  readonly isAuthenticated = computed(() => this.session() !== null);

  constructor() {
    this.scheduleExpiry();
  }

  get token(): string | null {
    const s = this.session();
    if (!s) return null;
    if (this.isExpired(s)) {
      this.clear();
      return null;
    }
    return s.token;
  }

  login(loginType: Role, loginId: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${API_URL}/auth/login`, { loginType, loginId: loginId.trim(), password })
      .pipe(
        tap((res) => {
          const s: Session = { token: res.token, expiresAtUtc: res.expiresAtUtc, user: res.user };
          sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
          this.session.set(s);
          this.scheduleExpiry();
        }),
      );
  }

  /** Revokes the token server-side (best effort), clears local state and goes to the login page. */
  logout(options: { callServer?: boolean; reason?: 'expired' } = {}): void {
    const token = this.session()?.token;
    if (options.callServer !== false && token) {
      this.http
        .post(`${API_URL}/auth/logout`, {}, { headers: { Authorization: `Bearer ${token}` } })
        .subscribe({ error: () => void 0 });
    }
    this.clear();
    void this.router.navigate(['/login'], { queryParams: options.reason ? { reason: options.reason } : {} });
  }

  changePassword(body: { currentPassword: string; newPassword: string; confirmPassword: string }) {
    return this.http.post<void>(`${API_URL}/auth/change-password`, body);
  }

  homeUrl(role: Role | null = this.role()): string {
    return role === 'HR' ? '/hr/dashboard' : role === 'Employee' ? '/employee/dashboard' : '/login';
  }

  private clear(): void {
    clearTimeout(this.expiryTimer);
    sessionStorage.removeItem(STORAGE_KEY);
    this.session.set(null);
  }

  private scheduleExpiry(): void {
    clearTimeout(this.expiryTimer);
    const s = this.session();
    if (!s) return;
    const ms = new Date(s.expiresAtUtc).getTime() - Date.now();
    // setTimeout overflows above ~24.8 days; tokens here live for an hour.
    this.expiryTimer = setTimeout(() => this.logout({ callServer: false, reason: 'expired' }), Math.max(0, Math.min(ms, 2 ** 31 - 1)));
  }

  private isExpired(s: Session): boolean {
    return new Date(s.expiresAtUtc).getTime() <= Date.now();
  }

  private restore(): Session | null {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Session;
      if (!s?.token || !s.user || this.isExpired(s)) {
        sessionStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return s;
    } catch {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
  }
}
