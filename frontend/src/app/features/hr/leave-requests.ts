import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { debounceTime, distinctUntilChanged, filter } from 'rxjs';
import { HrApi, LookupsApi } from '../../core/api';
import { applyServerErrors } from '../../core/http-errors';
import { Leave, LEAVE_STATUSES, LEAVE_TYPES } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { PagedList } from '../../shared/paged-list';
import { SHARED_UI } from '../../shared/ui';
import { AppValidators } from '../../shared/validators';

type LeaveFilters = { search: string; status: string; type: string; department: string; from: string; to: string };

@Component({
  selector: 'app-leave-requests',
  imports: [ReactiveFormsModule, DatePipe, ...SHARED_UI],
  templateUrl: './leave-requests.html',
})
export class LeaveRequestsPage implements OnInit {
  private readonly api = inject(HrApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  /** ?status=Pending from the dashboard links. */
  readonly status = input<string>();

  protected readonly lookups = toSignal(inject(LookupsApi).lookups$);
  protected readonly statuses = LEAVE_STATUSES;
  protected readonly types = LEAVE_TYPES;

  protected readonly list = new PagedList<Leave, LeaveFilters>((q) => this.api.leaves(q), {
    sortBy: 'appliedOn', sortDir: 'desc',
  });

  protected readonly filterForm = this.fb.group(
    {
      search: ['', Validators.maxLength(100)],
      status: [''],
      type: [''],
      department: [''],
      from: [''],
      to: [''],
    },
    { validators: AppValidators.dateRange('from', 'to', '"To" must be on or after "From".') },
  );

  // ---- review dialog
  protected readonly reviewing = signal<Leave | null>(null);
  protected readonly saving = signal(false);
  protected readonly reviewError = signal<string | null>(null);
  protected readonly reviewForm = this.fb.group({
    decision: ['' as '' | 'Approved' | 'Rejected', Validators.required],
    comment: ['', [Validators.maxLength(300)]],
  });

  ngOnInit(): void {
    const initial = this.status();
    if (initial && (LEAVE_STATUSES as string[]).includes(initial)) {
      this.filterForm.controls.status.setValue(initial, { emitEvent: false });
    }
    this.list.setFilters(this.filterForm.getRawValue());

    this.filterForm.valueChanges
      .pipe(
        debounceTime(300),
        filter(() => this.filterForm.valid),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.list.setFilters(this.filterForm.getRawValue()));

    // Comment becomes mandatory (min 5 chars) when rejecting.
    this.reviewForm.controls.decision.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((d) => {
      const comment = this.reviewForm.controls.comment;
      comment.setValidators(
        d === 'Rejected'
          ? [Validators.required, Validators.minLength(5), Validators.maxLength(300), AppValidators.notBlank]
          : [Validators.maxLength(300)],
      );
      comment.updateValueAndValidity();
    });
  }

  protected clearFilters(): void {
    this.filterForm.reset();
  }

  protected openReview(l: Leave, decision: 'Approved' | 'Rejected'): void {
    this.reviewError.set(null);
    this.reviewForm.reset();
    this.reviewForm.controls.decision.setValue(decision);
    this.reviewing.set(l);
  }

  protected submitReview(): void {
    const l = this.reviewing();
    if (!l) return;
    if (this.reviewForm.invalid) {
      this.reviewForm.markAllAsTouched();
      return;
    }
    const { decision, comment } = this.reviewForm.getRawValue();
    this.saving.set(true);
    this.api.reviewLeave(l.id, decision as 'Approved' | 'Rejected', comment.trim() || null).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.reviewing.set(null);
        this.toast.show(`Leave for ${res.employeeName} ${res.status.toLowerCase()}.`, res.status === 'Approved' ? 'success' : 'info');
        this.list.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.reviewError.set(applyServerErrors(this.reviewForm, err, 'Could not save the decision.'));
        this.list.reload();
      },
    });
  }
}
