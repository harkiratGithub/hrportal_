import { Component, computed, HostListener, input, output, Pipe, PipeTransform } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { of, startWith, switchMap } from 'rxjs';
import { SortState } from './paged-list';

/** "WorkFromHome" -> "Work From Home", "OnLeave" -> "On Leave". */
@Pipe({ name: 'label' })
export class LabelPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return (value ?? '').replace(/([a-z])([A-Z])/g, '$1 $2');
  }
}

export type Tone = 'green' | 'amber' | 'red' | 'blue' | 'purple' | 'gray' | 'teal';

/** Single source of truth for status color coding across the app. */
export const TONES: Record<string, Tone> = {
  // employee status
  Active: 'green', Probation: 'blue', OnLeave: 'amber', Inactive: 'red',
  // attendance
  Present: 'green', Late: 'amber', HalfDay: 'purple', WorkFromHome: 'blue', Absent: 'red',
  // leave status
  Pending: 'amber', Approved: 'green', Rejected: 'red', Cancelled: 'gray',
  // leave types
  Annual: 'blue', Sick: 'red', Casual: 'purple', Unpaid: 'gray',
  // employment type
  FullTime: 'teal', PartTime: 'purple', Contract: 'amber', Intern: 'blue',
};

@Component({
  selector: 'app-badge',
  imports: [LabelPipe],
  template: `<span class="badge" [class]="'badge badge--' + tone()"><i class="dot"></i>{{ value() | label }}</span>`,
})
export class Badge {
  readonly value = input.required<string>();
  /** Override tone for the "OnLeave" attendance row etc. */
  readonly toneOverride = input<Tone | null>(null, { alias: 'tone' });
  protected readonly tone = computed(() => this.toneOverride() ?? TONES[this.value()] ?? 'gray');
}

/** Clickable, keyboard-accessible sortable table header: <th appSort="name" [state]="list">Name</th> */
@Component({
  selector: 'th[appSort]',
  template: `<span class="sort-head">
    <ng-content />
    <span class="sort-icon" [class.active]="active()">{{ active() ? (state().sortDir() === 'asc' ? '▲' : '▼') : '⇅' }}</span>
  </span>`,
  host: {
    class: 'sortable',
    tabindex: '0',
    role: 'columnheader',
    '[attr.aria-sort]': "active() ? (state().sortDir() === 'asc' ? 'ascending' : 'descending') : 'none'",
    '(click)': 'state().toggleSort(appSort())',
    '(keydown.enter)': 'state().toggleSort(appSort())',
    '(keydown.space)': '$event.preventDefault(); state().toggleSort(appSort())',
  },
})
export class SortHeader {
  readonly appSort = input.required<string>();
  readonly state = input.required<SortState>();
  protected readonly active = computed(() => this.state().sortBy() === this.appSort());
}

@Component({
  selector: 'app-pagination',
  template: `
    <div class="pagination">
      <span class="muted">
        @if (total() > 0) { Showing <b>{{ from() }}–{{ to() }}</b> of <b>{{ total() }}</b> } @else { No records }
      </span>
      <div class="pager">
        <label class="page-size">Rows
          <select [value]="pageSize()" (change)="pageSizeChange.emit(+$any($event.target).value)" aria-label="Rows per page">
            @for (s of sizes; track s) { <option [value]="s" [selected]="s === pageSize()">{{ s }}</option> }
          </select>
        </label>
        <button type="button" class="pg" (click)="go(1)" [disabled]="page() <= 1" aria-label="First page">«</button>
        <button type="button" class="pg" (click)="go(page() - 1)" [disabled]="page() <= 1" aria-label="Previous page">‹</button>
        @for (p of pages(); track $index) {
          @if (p === -1) { <span class="pg-gap">…</span> }
          @else { <button type="button" class="pg" [class.current]="p === page()" (click)="go(p)" [attr.aria-current]="p === page() ? 'page' : null">{{ p }}</button> }
        }
        <button type="button" class="pg" (click)="go(page() + 1)" [disabled]="page() >= totalPages()" aria-label="Next page">›</button>
        <button type="button" class="pg" (click)="go(totalPages())" [disabled]="page() >= totalPages()" aria-label="Last page">»</button>
      </div>
    </div>`,
})
export class Pagination {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();
  protected readonly sizes = [5, 10, 20, 50];

  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  protected readonly from = computed(() => (this.page() - 1) * this.pageSize() + 1);
  protected readonly to = computed(() => Math.min(this.page() * this.pageSize(), this.total()));
  /** Page numbers with -1 marking an ellipsis, e.g. 1 … 4 5 6 … 12 */
  protected readonly pages = computed(() => {
    const n = this.totalPages(), c = this.page();
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
    const set = [1, n, c - 1, c, c + 1].filter((p) => p >= 1 && p <= n);
    const sorted = [...new Set(set)].sort((a, b) => a - b);
    const out: number[] = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - sorted[i - 1] > 1) out.push(-1);
      out.push(p);
    });
    return out;
  });

  protected go(p: number): void {
    const target = Math.min(Math.max(1, p), this.totalPages());
    if (target !== this.page()) this.pageChange.emit(target);
  }
}

/** Shows the first validation message of a control once it was touched (or the form submitted). */
@Component({
  selector: 'app-field-error',
  template: `@if (message(); as m) { <div class="field-error" role="alert">{{ m }}</div> }`,
})
export class FieldError {
  readonly control = input.required<AbstractControl | null>();
  readonly label = input('This field');
  /** Message used for `pattern` errors. */
  readonly patternMessage = input<string | null>(null);
  /**
   * Components are OnPush by default (Angular 22), and control state is not a signal,
   * so we turn the control's unified `events` stream (value/status/touched) into a signal.
   */
  private readonly controlEvent = toSignal(
    toObservable(this.control).pipe(switchMap((c) => (c ? c.events.pipe(startWith(null)) : of(null)))),
  );

  protected readonly message = computed(() => {
    this.controlEvent();
    const c = this.control();
    if (!c || !c.errors || !(c.touched || c.dirty)) return null;
    const e = c.errors;
    const l = this.label();
    if (e['required']) return `${l} is required.`;
    if (e['email']) return 'Enter a valid email address.';
    if (e['minlength']) return `${l} must be at least ${e['minlength'].requiredLength} characters.`;
    if (e['maxlength']) return `${l} must be at most ${e['maxlength'].requiredLength} characters.`;
    if (e['min']) return `${l} must be at least ${e['min'].min}.`;
    if (e['max']) return `${l} must be at most ${e['max'].max}.`;
    if (e['pattern']) return this.patternMessage() ?? `${l} has an invalid format.`;
    if (e['server']) return e['server'];
    const custom = Object.values(e).find((v) => typeof v === 'string');
    return (custom as string) ?? `${l} is invalid.`;
  });
}

@Component({
  selector: 'app-modal',
  template: `
    <div class="modal-backdrop" (click)="closed.emit()"></div>
    <div class="modal" [class.modal--wide]="wide()" role="dialog" aria-modal="true" [attr.aria-label]="title()">
      <header class="modal-head">
        <h2>{{ title() }}</h2>
        <button type="button" class="icon-btn" (click)="closed.emit()" aria-label="Close">✕</button>
      </header>
      <div class="modal-body"><ng-content /></div>
    </div>`,
})
export class Modal {
  readonly title = input.required<string>();
  readonly wide = input(false);
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  protected onEsc(): void {
    this.closed.emit();
  }
}

/** Shared bundle for feature components. */
export const SHARED_UI = [LabelPipe, Badge, SortHeader, Pagination, FieldError, Modal] as const;
