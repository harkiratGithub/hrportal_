import { Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HrApi, LookupsApi } from '../../core/api';
import { applyServerErrors } from '../../core/http-errors';
import {
  Employee, EMPLOYEE_STATUSES, EmployeeStatus, EMPLOYMENT_TYPES, EmploymentType, UpsertEmployee,
} from '../../core/models';
import { FieldError, LabelPipe } from '../../shared/ui';
import { AppValidators, todayIso } from '../../shared/validators';

const NAME = /^[A-Za-z][A-Za-z' -]*$/;
const PHONE = /^\+?[0-9 ()-]{7,20}$/;

@Component({
  selector: 'app-employee-form',
  imports: [ReactiveFormsModule, FieldError, LabelPipe],
  templateUrl: './employee-form.html',
})
export class EmployeeForm implements OnInit {
  private readonly api = inject(HrApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly employee = input<Employee | null>(null);
  readonly saved = output<{ employee: Employee; loginId?: string; temporaryPassword?: string }>();
  readonly cancelled = output<void>();

  protected readonly lookups = toSignal(inject(LookupsApi).lookups$);
  protected readonly statuses = EMPLOYEE_STATUSES;
  protected readonly types = EMPLOYMENT_TYPES;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly department = signal('');
  protected readonly positions = computed(() => this.lookups()?.positions[this.department()] ?? []);
  protected readonly maxJoin = todayIso(90);

  protected readonly form = this.fb.group({
    firstName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(50), Validators.pattern(NAME)]],
    lastName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(50), Validators.pattern(NAME)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(120)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE)]],
    department: ['', Validators.required],
    position: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    managerName: ['', [Validators.maxLength(80), Validators.pattern(NAME)]],
    location: ['', Validators.required],
    dateOfBirth: ['', [Validators.required, AppValidators.age(18, 70)]],
    joinDate: ['', [Validators.required, AppValidators.maxDate(() => this.maxJoin, 'Join date cannot be more than 90 days ahead.')]],
    salary: [50000, [Validators.required, Validators.min(10000), Validators.max(1000000)]],
    employmentType: ['FullTime' as EmploymentType, Validators.required],
    status: ['Active' as EmployeeStatus, Validators.required],
    annualLeaveQuota: [18, [Validators.required, Validators.min(0), Validators.max(40)]],
    sickLeaveQuota: [10, [Validators.required, Validators.min(0), Validators.max(30)]],
    casualLeaveQuota: [8, [Validators.required, Validators.min(0), Validators.max(20)]],
  });

  protected readonly c = this.form.controls;

  ngOnInit(): void {
    const e = this.employee();
    if (e) {
      this.form.patchValue({ ...e, managerName: e.managerName ?? '' });
      this.department.set(e.department);
    }
    this.c.department.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((d) => {
      this.department.set(d);
      // Reset position when it does not belong to the new department.
      if (!this.positions().includes(this.c.position.value)) this.c.position.setValue('');
    });
  }

  protected submit(): void {
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Please fix the highlighted fields.');
      return;
    }
    const v = this.form.getRawValue();
    const body: UpsertEmployee = { ...v, managerName: v.managerName.trim() || null, salary: Number(v.salary) };
    const existing = this.employee();
    this.saving.set(true);

    const done = (employee: Employee, extra: { loginId?: string; temporaryPassword?: string } = {}) => {
      this.saving.set(false);
      this.saved.emit({ employee, ...extra });
    };
    const fail = (err: unknown) => {
      this.saving.set(false);
      this.error.set(applyServerErrors(this.form, err, 'Could not save the employee.') ?? 'Please fix the highlighted fields.');
    };

    if (existing) this.api.updateEmployee(existing.id, body).subscribe({ next: (e) => done(e), error: fail });
    else
      this.api.createEmployee(body).subscribe({
        next: (r) => done(r.employee, { loginId: r.loginId, temporaryPassword: r.temporaryPassword }),
        error: fail,
      });
  }
}
