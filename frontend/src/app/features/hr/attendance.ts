import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { debounceTime, distinctUntilChanged, filter, switchMap } from 'rxjs';
import { HrApi, LookupsApi } from '../../core/api';
import { Attendance, ATTENDANCE_STATUSES, AttendanceSummary } from '../../core/models';
import { PagedList } from '../../shared/paged-list';
import { SHARED_UI } from '../../shared/ui';
import { AppValidators, todayIso } from '../../shared/validators';

type AttendanceFilters = { search: string; status: string; department: string; from: string; to: string };

@Component({
  selector: 'app-hr-attendance',
  imports: [ReactiveFormsModule, DatePipe, DecimalPipe, ...SHARED_UI],
  templateUrl: './attendance.html',
})
export class HrAttendancePage {
  private readonly api = inject(HrApi);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly lookups = toSignal(inject(LookupsApi).lookups$);
  protected readonly statuses = ATTENDANCE_STATUSES;
  protected readonly today = todayIso();

  protected readonly filterForm = this.fb.group(
    {
      search: ['', Validators.maxLength(100)],
      status: [''],
      department: [''],
      from: [todayIso(), Validators.required],
      to: [todayIso(), [Validators.required, AppValidators.maxDate(() => this.today, 'Date cannot be in the future.')]],
    },
    { validators: AppValidators.dateRange('from', 'to', '"To" must be on or after "From".') },
  );

  protected readonly list = new PagedList<Attendance, AttendanceFilters>((q) => this.api.attendance(q), {
    sortBy: 'employeeCode', filters: this.filterForm.getRawValue(),
  });
  protected readonly summary = signal<AttendanceSummary | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Summary follows the list filters (without paging).
    this.filterForm.valueChanges
      .pipe(
        debounceTime(300),
        filter(() => this.filterForm.valid),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => this.list.setFilters(this.filterForm.getRawValue()));

    this.api.attendanceSummary(this.filterForm.getRawValue()).subscribe((s) => this.summary.set(s));
    this.filterForm.valueChanges
      .pipe(
        debounceTime(300),
        filter(() => this.filterForm.valid),
        switchMap(() => this.api.attendanceSummary(this.filterForm.getRawValue())),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((s) => this.summary.set(s));
  }

  protected quickRange(days: number): void {
    this.filterForm.patchValue({ from: todayIso(-days), to: todayIso() });
  }

  protected showStatus(status: string): void {
    this.filterForm.controls.status.setValue(this.filterForm.controls.status.value === status ? '' : status);
  }
}
