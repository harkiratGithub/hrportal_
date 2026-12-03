import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { debounceTime, distinctUntilChanged, filter, startWith, switchMap } from 'rxjs';
import { EmployeeApi } from '../../core/api';
import { Attendance, ATTENDANCE_STATUSES, AttendanceSummary } from '../../core/models';
import { PagedList } from '../../shared/paged-list';
import { SHARED_UI } from '../../shared/ui';
import { AppValidators, todayIso } from '../../shared/validators';

type Filters = { from: string; to: string; status: string };

@Component({
  selector: 'app-my-attendance',
  imports: [ReactiveFormsModule, DatePipe, DecimalPipe, ...SHARED_UI],
  templateUrl: './my-attendance.html',
})
export class MyAttendancePage {
  private readonly api = inject(EmployeeApi);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly statuses = ATTENDANCE_STATUSES;
  protected readonly today = todayIso();

  protected readonly filterForm = this.fb.group(
    {
      from: [todayIso(-29), Validators.required],
      to: [todayIso(), [Validators.required, AppValidators.maxDate(() => this.today, 'Date cannot be in the future.')]],
      status: [''],
    },
    { validators: AppValidators.dateRange('from', 'to', '"To" must be on or after "From".') },
  );

  protected readonly list = new PagedList<Attendance, Filters>((q) => this.api.attendance(q), {
    sortBy: 'date', sortDir: 'desc', filters: this.filterForm.getRawValue(),
  });
  protected readonly summary = signal<AttendanceSummary | null>(null);

  constructor() {
    const changes = this.filterForm.valueChanges.pipe(
      debounceTime(250),
      filter(() => this.filterForm.valid),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      takeUntilDestroyed(inject(DestroyRef)),
    );
    changes.subscribe(() => this.list.setFilters(this.filterForm.getRawValue()));
    changes
      .pipe(
        startWith(null),
        // Summary covers the date range only, so the status chips always show all counts.
        switchMap(() => {
          const { from, to } = this.filterForm.getRawValue();
          return this.api.attendanceSummary({ from, to });
        }),
      )
      .subscribe((s) => this.summary.set(s));
  }

  protected range(days: number): void {
    this.filterForm.patchValue({ from: todayIso(-days), to: todayIso() });
  }

  protected thisMonth(): void {
    const d = new Date();
    const first = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    this.filterForm.patchValue({ from: first, to: todayIso() });
  }

  protected toggleStatus(s: string): void {
    const c = this.filterForm.controls.status;
    c.setValue(c.value === s ? '' : s);
  }
}
