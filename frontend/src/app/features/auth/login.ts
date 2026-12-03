import { Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { applyServerErrors } from '../../core/http-errors';
import { Role } from '../../core/models';
import { FieldError } from '../../shared/ui';
import { AppValidators } from '../../shared/validators';

const PATTERNS: Record<Role, { regex: RegExp; message: string; label: string; placeholder: string }> = {
  HR: {
    regex: /^[A-Za-z0-9._]{3,50}$/,
    message: 'Username: 3–50 letters, numbers, dots or underscores.',
    label: 'Username',
    placeholder: 'e.g. admin',
  },
  Employee: {
    regex: /^[Ee][Mm][Pp]\d{4}$/,
    message: 'Employee ID must look like EMP1001.',
    label: 'Employee ID',
    placeholder: 'e.g. EMP1001',
  },
};

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, FieldError],
  templateUrl: './login.html',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Bound from the query string via withComponentInputBinding(). */
  readonly returnUrl = input<string>();
  readonly reason = input<string>();

  protected readonly role = signal<Role>('HR');
  protected readonly cfg = computed(() => PATTERNS[this.role()]);
  protected readonly showPassword = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    loginId: ['', [Validators.required, AppValidators.notBlank, Validators.pattern(PATTERNS.HR.regex)]],
    password: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(64)]],
  });

  protected switchRole(role: Role): void {
    if (role === this.role()) return;
    this.role.set(role);
    this.error.set(null);
    const id = this.form.controls.loginId;
    id.setValidators([Validators.required, AppValidators.notBlank, Validators.pattern(PATTERNS[role].regex)]);
    this.form.reset();
  }

  protected fillDemo(loginId: string, password: string): void {
    this.form.setValue({ loginId, password });
    this.form.markAllAsTouched();
  }

  protected submit(): void {
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { loginId, password } = this.form.getRawValue();
    this.submitting.set(true);
    this.auth.login(this.role(), loginId, password).subscribe({
      next: (res) => {
        this.submitting.set(false);
        const home = this.auth.homeUrl(res.user.role);
        const target = this.returnUrl();
        // Only follow returnUrl into the signed-in user's own area (and never off-site).
        const safe = target && target.startsWith(home.split('/').slice(0, 2).join('/') + '/') ? target : home;
        void this.router.navigateByUrl(safe);
      },
      error: (err) => {
        this.submitting.set(false);
        this.form.controls.password.reset();
        this.error.set(applyServerErrors(this.form, err, 'Sign-in failed. Please try again.'));
      },
    });
  }
}
