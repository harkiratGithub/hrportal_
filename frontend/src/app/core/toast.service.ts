import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';
export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  readonly toasts = signal<Toast[]>([]);

  show(message: string, kind: ToastKind = 'info', durationMs = 4000): void {
    // Avoid stacking identical messages (e.g. several parallel 401s).
    if (this.toasts().some((t) => t.message === message)) return;
    const toast = { id: this.nextId++, message, kind };
    this.toasts.update((list) => [...list, toast]);
    setTimeout(() => this.dismiss(toast.id), durationMs);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmText?: string;
  tone?: 'danger' | 'primary';
  resolve: (ok: boolean) => void;
}

/** Promise-based confirmation dialog rendered once by the root component. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly pending = signal<ConfirmRequest | null>(null);

  ask(options: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
    return new Promise((resolve) => this.pending.set({ ...options, resolve }));
  }

  answer(ok: boolean): void {
    this.pending()?.resolve(ok);
    this.pending.set(null);
  }
}
