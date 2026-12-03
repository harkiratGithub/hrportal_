import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormGroup } from '@angular/forms';

interface ProblemDetails {
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

/**
 * Copies ASP.NET Core ValidationProblemDetails field errors onto matching form controls
 * (as a `server` error) and returns a message for anything that did not map to a field.
 */
export function applyServerErrors(form: FormGroup | null, err: unknown, fallback = 'Request failed.'): string | null {
  if (!(err instanceof HttpErrorResponse)) return fallback;
  if (err.status === 0) return 'Cannot reach the server.';
  const body = (err.error ?? {}) as ProblemDetails;
  const unmapped: string[] = [];

  for (const [key, messages] of Object.entries(body.errors ?? {})) {
    const name = key.charAt(0).toLowerCase() + key.slice(1);
    const control: AbstractControl | null = form?.get(name) ?? null;
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: messages[0] });
      control.markAsTouched();
    } else {
      unmapped.push(...messages);
    }
  }
  if (unmapped.length) return unmapped.join(' ');
  if (body.errors && Object.keys(body.errors).length) return null; // all mapped to fields
  return body.detail ?? body.title ?? fallback;
}
