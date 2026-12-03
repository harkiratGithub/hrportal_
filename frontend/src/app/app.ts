import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConfirmService, ToastService } from './core/toast.service';
import { Modal } from './shared/ui';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Modal],
  template: `
    <router-outlet />

    <div class="toasts" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast toast--{{ t.kind }}" role="status">
          <span>{{ t.message }}</span>
          <button type="button" class="icon-btn" (click)="toast.dismiss(t.id)" aria-label="Dismiss">✕</button>
        </div>
      }
    </div>

    @if (confirm.pending(); as c) {
      <app-modal [title]="c.title" (closed)="confirm.answer(false)">
        <p>{{ c.message }}</p>
        <div class="form-actions">
          <button type="button" class="btn btn--ghost" (click)="confirm.answer(false)">Cancel</button>
          <button type="button" class="btn" [class.btn--danger]="c.tone === 'danger'" (click)="confirm.answer(true)">
            {{ c.confirmText ?? 'Confirm' }}
          </button>
        </div>
      </app-modal>
    }
  `,
})
export class App {
  protected readonly toast = inject(ToastService);
  protected readonly confirm = inject(ConfirmService);
}
