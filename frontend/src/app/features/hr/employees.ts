import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { debounceTime, distinctUntilChanged, filter } from 'rxjs';
import { HrApi, LookupsApi } from '../../core/api';
import { ConfirmService, ToastService } from '../../core/toast.service';
import { Employee, EMPLOYEE_STATUSES, EMPLOYMENT_TYPES } from '../../core/models';
import { PagedList } from '../../shared/paged-list';
import { SHARED_UI } from '../../shared/ui';
import { EmployeeForm } from './employee-form';

type EmployeeFilters = {
  search: string;
  department: string;
  status: string;
  employmentType: string;
  location: string;
};

@Component({
  selector: 'app-employees',
  imports: [ReactiveFormsModule, DatePipe, CurrencyPipe, EmployeeForm, ...SHARED_UI],
  templateUrl: './employees.html',
})
export class EmployeesPage {
  private readonly api = inject(HrApi);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly lookups = toSignal(inject(LookupsApi).lookups$);
  protected readonly statuses = EMPLOYEE_STATUSES;
  protected readonly types = EMPLOYMENT_TYPES;

  protected readonly list = new PagedList<Employee, EmployeeFilters>((q) => this.api.employees(q), { sortBy: 'employeeCode' });

  protected readonly filterForm = this.fb.group({
    search: ['', [Validators.maxLength(100)]],
    department: [''],
    status: [''],
    employmentType: [''],
    location: [''],
  });

  /** null = closed, 'new' = create, Employee = edit */
  protected readonly editing = signal<Employee | 'new' | null>(null);
  protected readonly credentials = signal<{ loginId: string; password: string; name: string } | null>(null);

  constructor() {
    this.filterForm.valueChanges
      .pipe(
        debounceTime(300),
        filter(() => this.filterForm.valid),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.list.setFilters(this.filterForm.getRawValue()));
  }

  protected clearFilters(): void {
    this.filterForm.reset();
  }

  protected get activeFilterCount(): number {
    return Object.values(this.filterForm.getRawValue()).filter((v) => !!v).length;
  }

  protected onSaved(result: { employee: Employee; loginId?: string; temporaryPassword?: string }): void {
    const isNew = this.editing() === 'new';
    this.editing.set(null);
    this.list.reload();
    if (isNew && result.loginId && result.temporaryPassword) {
      this.credentials.set({ loginId: result.loginId, password: result.temporaryPassword, name: result.employee.fullName });
    } else {
      this.toast.show(`${result.employee.fullName} was updated.`, 'success');
    }
  }

  protected async deactivate(e: Employee): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Deactivate employee?',
      message: `${e.fullName} (${e.employeeCode}) will be marked Inactive and can no longer sign in.`,
      confirmText: 'Deactivate',
      tone: 'danger',
    });
    if (!ok) return;
    this.api.deactivateEmployee(e.id).subscribe({
      next: () => {
        this.toast.show(`${e.fullName} was deactivated.`, 'success');
        this.list.reload();
      },
      error: () => this.toast.show('Could not deactivate the employee.', 'error'),
    });
  }
}
