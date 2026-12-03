import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_URL } from '../api';
import { ToastService } from '../toast.service';
import { AuthService } from './auth.service';

/** Adds the bearer token to API calls and handles 401/403/429/network errors centrally. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);
  const isApi = req.url.startsWith(API_URL);
  const isLogin = req.url.endsWith('/auth/login');

  const token = isApi && !isLogin && !req.headers.has('Authorization') ? auth.token : null;
  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(request).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && isApi && !isLogin) {
        if (err.status === 401 && !req.url.endsWith('/auth/logout')) {
          toast.show('Your session has ended. Please sign in again.', 'warning');
          auth.logout({ callServer: false, reason: 'expired' });
        } else if (err.status === 403) {
          toast.show('You do not have permission to do that.', 'error');
        } else if (err.status === 429) {
          toast.show('Too many requests. Please wait a moment and try again.', 'warning');
        } else if (err.status === 0) {
          toast.show('Cannot reach the server. Is the API running on port 5080?', 'error');
        } else if (err.status >= 500) {
          toast.show('Something went wrong on the server.', 'error');
        }
      }
      return throwError(() => err);
    }),
  );
};
