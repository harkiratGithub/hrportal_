import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { debounceTime, distinctUntilChanged, map, startWith } from 'rxjs';
import { EmployeeApi } from '../../core/api';
import { applyServerErrors } from '../../core/http-errors';
import { Leave, LeaveBalance, LEAVE_STATUSES, LEAVE_TYPES, LeaveType } from '../../core/models';
import { ConfirmService, ToastService } from '../../core/toast.service';
import { PagedList } from '../../shared/paged-list';
import { SHARED_UI, Tone } from '../../shared/ui';
import { AppValidators, todayIso } from '../../shared/validators';

type Filters = { status: string; type: string; when: string };

/** Mon–Fri days in an inclusive yyyy-MM-dd range (mirrors the API's LeaveCalculator). */
function businessDays(start: string, end: string): number {
  if (!start || !end || end < start) return 0;
  let n = 0;
  for (let d = new Date(start + 'T00:00:00'); d <= new Date(end + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) n++;
  }
  return n;
}

@Component({
  selector: 'app-my-leaves',
  imports: [ReactiveFormsModule, DatePipe, ...SHARED_UI],
  templateUrl: './my-leaves.html',
})
export class MyLeavesPage {
  private readonly api = inject(EmployeeApi);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly statuses = LEAVE_STATUSES;
  protected readonly types = LEAVE_TYPES;
  protected readonly today = todayIso();
  protected readonly maxDate = todayIso(365);

  protected readonly balances = signal<LeaveBalance[]>([]);

  protected readonly filterForm = this.fb.group({ status: [''], type: [''], when: [''] });
  protected readonly list = new PagedList<Leave, Filters>((q) => this.api.leaves(q), { sortBy: 'startDate', sortDir: 'desc' });

  // ---- apply form
  protected readonly applying = signal(false);
  protected readonly saving = signal(false);
  protected readonly applyError = signal<string | null>(null);
  protected readonly applyForm = this.fb.group(
    {
      type: ['' as LeaveType | '', Validators.required],
      startDate: ['', [Validators.required, AppValidators.notPastDate, AppValidators.maxDate(() => this.maxDate, 'Leave can be planned at most one year ahead.')]],
      endDate: ['', [Validators.required]],
      reason: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(500), AppValidators.notBlank]],
    },
    { validators: AppValidators.dateRange('startDate', 'endDate') },
  );
  private readonly applyValue = toSignal(
    this.applyForm.valueChanges.pipe(startWith(null), map(() => this.applyForm.getRawValue())),
    { requireSync: true },
  );
  protected readonly requestedDays = computed(() => {
    const v = this.applyValue();
    return businessDays(v.startDate, v.endDate);
  });
  protected readonly selectedBalance = computed(() => this.balances().find((b) => b.type === this.applyValue().type) ?? null);
  /** Days still available after already-pending requests; null for unpaid leave. */
  protected readonly available = computed(() => {
    const b = this.selectedBalance();
    return !b || b.type === 'Unpaid' ? null : Math.max(0, b.remaining - b.pending);
  });
  protected readonly overBalance = computed(() => {
    const a = this.available();
    return a !== null && this.requestedDays() > a;
  });
  protected readonly onlyWeekend = computed(() => {
    const v = this.applyValue();
    return !!v.startDate && !!v.endDate && v.endDate >= v.startDate && this.requestedDays() === 0;
  });

  constructor() {
    this.loadBalances();
    this.filterForm.valueChanges
      .pipe(debounceTime(150), distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.list.setFilters(this.filterForm.getRawValue()));
  }

  protected balanceTone(b: LeaveBalance): Tone {
    if (b.quota === 0) return 'gray';
    const r = b.remaining / b.quota;
    return r > 0.5 ? 'green' : r > 0.2 ? 'amber' : 'red';
  }

  protected openApply(): void {
    this.applyForm.reset();
    this.applyError.set(null);
    this.applying.set(true);
  }

  protected submitApply(): void {
    this.applyError.set(null);
    if (this.applyForm.invalid || this.overBalance() || this.onlyWeekend()) {
      this.applyForm.markAllAsTouched();
      if (this.overBalance()) this.applyError.set(`You only have ${this.available()} day(s) of ${this.applyValue().type} leave available.`);
      return;
    }
    const v = this.applyForm.getRawValue();
    this.saving.set(true);
    this.api.applyLeave({ type: v.type as LeaveType, startDate: v.startDate, endDate: v.endDate, reason: v.reason.trim() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.applying.set(false);
        this.toast.show('Leave request submitted for approval.', 'success');
        this.list.reload();
        this.loadBalances();
      },
      error: (err) => {
        this.saving.set(false);
        this.applyError.set(applyServerErrors(this.applyForm, err, 'Could not submit the request.'));
      },
    });
  }

  protected async cancel(l: Leave): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Cancel leave request?',
      message: `Your ${l.type.toLowerCase()} leave request for ${l.days} day(s) will be withdrawn.`,
      confirmText: 'Withdraw request',
      tone: 'danger',
    });
    if (!ok) return;
    this.api.cancelLeave(l.id).subscribe({
      next: () => {
        this.toast.show('Leave request cancelled.', 'success');
        this.list.reload();
        this.loadBalances();
      },
      error: () => this.toast.show('Could not cancel the request.', 'error'),
    });
  }

  private loadBalances(): void {
    this.api.balances().subscribe((b) => this.balances.set(b));
  }
}
