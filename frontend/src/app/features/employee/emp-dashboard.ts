import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EmployeeApi } from '../../core/api';
import { EmployeeDashboard, Leave, LeaveBalance } from '../../core/models';
import { Badge, LabelPipe, Tone } from '../../shared/ui';
import { todayIso } from '../../shared/validators';

@Component({
  selector: 'app-emp-dashboard',
  imports: [RouterLink, DatePipe, DecimalPipe, Badge, LabelPipe],
  templateUrl: './emp-dashboard.html',
})
export class EmployeeDashboardPage {
  private readonly api = inject(EmployeeApi);
  protected readonly data = signal<EmployeeDashboard | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  })();

  protected readonly monthSegments = computed(() => {
    const m = this.data()?.monthAttendance;
    if (!m) return [];
    const rows: { label: string; count: number; tone: Tone }[] = [
      { label: 'Present', count: m.present, tone: 'green' },
      { label: 'Late', count: m.late, tone: 'amber' },
      { label: 'Work from home', count: m.workFromHome, tone: 'blue' },
      { label: 'Half day', count: m.halfDay, tone: 'purple' },
      { label: 'On leave', count: m.onLeave, tone: 'gray' },
      { label: 'Absent', count: m.absent, tone: 'red' },
    ];
    return rows;
  });

  protected readonly rateTone = computed<Tone>(() => {
    const r = this.data()?.monthAttendance.attendanceRate ?? 0;
    return r >= 90 ? 'green' : r >= 75 ? 'amber' : 'red';
  });

  protected readonly balances = computed(() => (this.data()?.leaveBalances ?? []).filter((b) => b.type !== 'Unpaid'));

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.dashboard().subscribe({
      next: (d) => this.data.set(d),
      error: () => this.error.set('Could not load your dashboard.'),
    });
  }

  /** Green when plenty is left, amber when getting low, red when (almost) used up. */
  protected balanceTone(b: LeaveBalance): Tone {
    if (b.quota === 0) return 'gray';
    const ratio = b.remaining / b.quota;
    return ratio > 0.5 ? 'green' : ratio > 0.2 ? 'amber' : 'red';
  }

  protected countdown(l: Leave): string {
    const today = todayIso();
    if (l.startDate <= today) return 'Ongoing';
    const days = Math.round((new Date(l.startDate).getTime() - new Date(today).getTime()) / 86_400_000);
    return days === 1 ? 'Tomorrow' : `In ${days} days`;
  }
}
