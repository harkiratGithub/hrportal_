import { computed, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, finalize, map, Observable, of, switchMap, tap } from 'rxjs';
import { ListQuery, PagedResult, SortDir } from '../core/models';

export interface SortState {
  sortBy: () => string;
  sortDir: () => SortDir;
  toggleSort(column: string): void;
}

/**
 * Server-side paging/sorting/filtering state for a table, built on signals.
 * Any change to page, size, sort or filters re-queries the API (switchMap cancels stale requests).
 * Must be created in an injection context (a component field initializer).
 */
export class PagedList<T, F extends Record<string, string | number | null | undefined>> implements SortState {
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly sortBy = signal<string>('');
  readonly sortDir = signal<SortDir>('asc');
  readonly filters = signal<F>({} as F);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  private readonly reloadTick = signal(0);

  readonly query = computed<ListQuery>(() => ({
    ...this.filters(),
    page: this.page(),
    pageSize: this.pageSize(),
    sortBy: this.sortBy(),
    sortDir: this.sortDir(),
    _: this.reloadTick(),
  }));

  readonly result;
  readonly items = computed(() => this.result()?.items ?? []);
  readonly total = computed(() => this.result()?.totalCount ?? 0);

  constructor(
    loader: (q: ListQuery) => Observable<PagedResult<T>>,
    init: { sortBy?: string; sortDir?: SortDir; pageSize?: number; filters?: F } = {},
  ) {
    if (init.sortBy) this.sortBy.set(init.sortBy);
    if (init.sortDir) this.sortDir.set(init.sortDir);
    if (init.pageSize) this.pageSize.set(init.pageSize);
    if (init.filters) this.filters.set(init.filters);

    this.result = toSignal(
      toObservable(this.query).pipe(
        debounceTime(0), // coalesce several signal writes made in the same tick
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap((q) => {
          const { _: _tick, ...params } = q;
          return loader(params as ListQuery).pipe(
            map((r): PagedResult<T> | undefined => r),
            catchError(() => {
              this.error.set('Could not load data. Please try again.');
              return of(undefined);
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
      ),
    );
  }

  toggleSort(column: string): void {
    if (this.sortBy() === column) this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
    else {
      this.sortBy.set(column);
      this.sortDir.set('asc');
    }
    this.page.set(1);
  }

  setFilters(filters: F): void {
    this.filters.set(filters);
    this.page.set(1);
  }

  setPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }

  reload(): void {
    this.reloadTick.update((n) => n + 1);
  }
}
