import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { EmployeeApi } from '../../core/api';
import { AuthService } from '../../core/auth/auth.service';
import { applyServerErrors } from '../../core/http-errors';
import { Employee } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { Badge, FieldError, LabelPipe } from '../../shared/ui';
import { AppValidators } from '../../shared/validators';

@Component({
  selector: 'app-account',
  imports: [ReactiveFormsModule, DatePipe, Badge, FieldError, LabelPipe],
  templateUrl: './account.html',
})
export class AccountPage {
  protected readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly profile = signal<Employee | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly show = signal(false);

  protected readonly form = this.fb.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(64), AppValidators.strongPassword]],
      confirmPassword: ['', Validators.required],
    },
    { validators: AppValidators.match('newPassword', 'confirmPassword', 'Passwords do not match.') },
  );
  protected readonly c = this.form.controls;

  constructor() {
    if (this.auth.role() === 'Employee') {
      inject(EmployeeApi).dashboard().subscribe((d) => this.profile.set(d.profile));
    }
  }

  protected submit(): void {
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.auth.changePassword(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.form.reset();
        this.toast.show('Password changed. Use the new password next time you sign in.', 'success');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(applyServerErrors(this.form, err, 'Could not change the password.'));
      },
    });
  }
}
