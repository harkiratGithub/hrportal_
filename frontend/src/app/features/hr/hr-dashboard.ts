import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HrApi } from '../../core/api';
import { HrDashboard } from '../../core/models';
import { Badge, TONES, Tone } from '../../shared/ui';

interface Segment {
  key: string;
  label: string;
  count: number;
  tone: Tone;
  pct: number;
}

@Component({
  selector: 'app-hr-dashboard',
  imports: [RouterLink, DatePipe, Badge],
  templateUrl: './hr-dashboard.html',
})
export class HrDashboardPage {
  private readonly api = inject(HrApi);
  protected readonly data = signal<HrDashboard | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly today = new Date();

  /** Stacked-bar segments for today's attendance, in a fixed order (color follows the status, not rank). */
  protected readonly segments = computed<Segment[]>(() => {
    const a = this.data()?.todayAttendance;
    if (!a) return [];
    const rows: [string, string, number][] = [
      ['Present', 'Present', a.present],
      ['Late', 'Late', a.late],
      ['WorkFromHome', 'Work from home', a.workFromHome],
      ['HalfDay', 'Half day', a.halfDay],
      ['OnLeave', 'On leave', a.onLeave],
      ['Absent', 'Absent', a.absent],
    ];
    const total = rows.reduce((s, r) => s + r[2], 0) || 1;
    return rows.map(([key, label, count]) => ({
      key, label, count, pct: (count / total) * 100,
      tone: key === 'OnLeave' ? 'gray' : (TONES[key] ?? 'gray'),
    }));
  });

  protected readonly maxHeadcount = computed(() => Math.max(1, ...(this.data()?.headcount.map((h) => h.count) ?? [1])));

  protected readonly rateTone = computed<Tone>(() => {
    const r = this.data()?.todayAttendance.attendanceRate ?? 0;
    return r >= 90 ? 'green' : r >= 75 ? 'amber' : 'red';
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.api.dashboard().subscribe({
      next: (d) => this.data.set(d),
      error: () => this.error.set('Could not load the dashboard.'),
    });
  }
}
