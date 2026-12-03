import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { shareReplay } from 'rxjs';
import {
  Attendance, AttendanceSummary, Employee, EmployeeCreated, EmployeeDashboard, HrDashboard, Leave,
  LeaveBalance, LeaveStatus, LeaveType, ListQuery, Lookups, PagedResult, UpsertEmployee,
} from './models';

/** Relative URL: `ng serve` proxies /api to the .NET API (see proxy.conf.json). */
export const API_URL = '/api';

export function toParams(q: Record<string, unknown>): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(q)) {
    if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
  }
  return p;
}

@Injectable({ providedIn: 'root' })
export class LookupsApi {
  private readonly http = inject(HttpClient);
  /** Cached for the app's lifetime. */
  readonly lookups$ = this.http.get<Lookups>(`${API_URL}/lookups`).pipe(shareReplay(1));
}

@Injectable({ providedIn: 'root' })
export class HrApi {
  private readonly http = inject(HttpClient);

  dashboard() {
    return this.http.get<HrDashboard>(`${API_URL}/hr/dashboard`);
  }
  employees(q: ListQuery) {
    return this.http.get<PagedResult<Employee>>(`${API_URL}/employees`, { params: toParams(q) });
  }
  createEmployee(body: UpsertEmployee) {
    return this.http.post<EmployeeCreated>(`${API_URL}/employees`, body);
  }
  updateEmployee(id: number, body: UpsertEmployee) {
    return this.http.put<Employee>(`${API_URL}/employees/${id}`, body);
  }
  deactivateEmployee(id: number) {
    return this.http.delete<void>(`${API_URL}/employees/${id}`);
  }
  leaves(q: ListQuery) {
    return this.http.get<PagedResult<Leave>>(`${API_URL}/leaves`, { params: toParams(q) });
  }
  reviewLeave(id: number, decision: Extract<LeaveStatus, 'Approved' | 'Rejected'>, comment: string | null) {
    return this.http.put<Leave>(`${API_URL}/leaves/${id}/review`, { decision, comment });
  }
  attendance(q: ListQuery) {
    return this.http.get<PagedResult<Attendance>>(`${API_URL}/attendance`, { params: toParams(q) });
  }
  attendanceSummary(q: Record<string, unknown>) {
    return this.http.get<AttendanceSummary>(`${API_URL}/attendance/summary`, { params: toParams(q) });
  }
}

@Injectable({ providedIn: 'root' })
export class EmployeeApi {
  private readonly http = inject(HttpClient);

  dashboard() {
    return this.http.get<EmployeeDashboard>(`${API_URL}/me/dashboard`);
  }
  balances() {
    return this.http.get<LeaveBalance[]>(`${API_URL}/me/leave-balances`);
  }
  attendance(q: ListQuery) {
    return this.http.get<PagedResult<Attendance>>(`${API_URL}/me/attendance`, { params: toParams(q) });
  }
  attendanceSummary(q: Record<string, unknown>) {
    return this.http.get<AttendanceSummary>(`${API_URL}/me/attendance/summary`, { params: toParams(q) });
  }
  leaves(q: ListQuery) {
    return this.http.get<PagedResult<Leave>>(`${API_URL}/me/leaves`, { params: toParams(q) });
  }
  applyLeave(body: { type: LeaveType; startDate: string; endDate: string; reason: string }) {
    return this.http.post<Leave>(`${API_URL}/me/leaves`, body);
  }
  cancelLeave(id: number) {
    return this.http.post<void>(`${API_URL}/me/leaves/${id}/cancel`, {});
  }
}
