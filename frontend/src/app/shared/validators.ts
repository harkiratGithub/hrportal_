import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** yyyy-MM-dd for today in local time (what <input type="date"> uses). */
export function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toIso(d);
}

export function toIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Custom validators return { key: 'human readable message' } so FieldError can display them directly. */
export class AppValidators {
  /** Rejects values that are only whitespace. */
  static notBlank: ValidatorFn = (c) =>
    typeof c.value === 'string' && c.value.length > 0 && c.value.trim().length === 0
      ? { blank: 'This field cannot be only spaces.' }
      : null;

  static notPastDate: ValidatorFn = (c) =>
    c.value && c.value < todayIso() ? { pastDate: 'Date cannot be in the past.' } : null;

  static maxDate(iso: () => string, message: string): ValidatorFn {
    return (c) => (c.value && c.value > iso() ? { maxDate: message } : null);
  }

  /** Age between min and max years, computed from a yyyy-MM-dd birth date. */
  static age(min: number, max: number): ValidatorFn {
    return (c) => {
      if (!c.value) return null;
      const dob = new Date(c.value);
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      const m = now.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
      return age < min || age > max ? { age: `Age must be between ${min} and ${max} years.` } : null;
    };
  }

  static strongPassword: ValidatorFn = (c) => {
    const v: string = c.value ?? '';
    if (!v) return null;
    const missing = [
      /[a-z]/.test(v) ? null : 'a lowercase letter',
      /[A-Z]/.test(v) ? null : 'an uppercase letter',
      /\d/.test(v) ? null : 'a digit',
      /[^A-Za-z0-9]/.test(v) ? null : 'a symbol',
    ].filter(Boolean);
    return missing.length ? { weakPassword: `Password needs ${missing.join(', ')}.` } : null;
  };

  /**
   * Group validator: `end` must be on/after `start` (dates as yyyy-MM-dd strings).
   * The error is put on the end control so it shows next to that field.
   */
  static dateRange(start: string, end: string, message = 'End date must be on or after the start date.'): ValidatorFn {
    return (group: AbstractControl): ValidationErrors | null => {
      const s = group.get(start)?.value;
      const e = group.get(end);
      if (!e) return null;
      const invalid = !!s && !!e.value && e.value < s;
      setGroupError(e, 'range', invalid ? message : null);
      return invalid ? { range: message } : null;
    };
  }

  /** Group validator: two controls must have equal values (error on the second). */
  static match(a: string, b: string, message: string): ValidatorFn {
    return (group: AbstractControl): ValidationErrors | null => {
      const first = group.get(a)?.value;
      const second = group.get(b);
      if (!second) return null;
      const invalid = !!second.value && first !== second.value;
      setGroupError(second, 'mismatch', invalid ? message : null);
      return invalid ? { mismatch: message } : null;
    };
  }
}

/** Adds/removes a single error key on a child control without touching its other errors. */
function setGroupError(c: AbstractControl, key: string, message: string | null): void {
  const errors = { ...(c.errors ?? {}) };
  if (message) errors[key] = message;
  else delete errors[key];
  // Only emit when something changed, so FieldError (which listens to control events) refreshes.
  const had = !!c.errors?.[key];
  if (had === !!message) return;
  c.setErrors(Object.keys(errors).length ? errors : null);
}
