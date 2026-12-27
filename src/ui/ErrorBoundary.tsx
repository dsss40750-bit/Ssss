import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  language?: 'ar' | 'en';
  resetKey?: string | number;
  onGoHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('UI ErrorBoundary caught an error:', error?.message, info?.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleReload = (): void => {
    try {
      window.location.reload();
    } catch {
      this.setState({ hasError: false, errorMessage: '' });
    }
  };

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isAr = (this.props.language ?? 'ar') === 'ar';

    return (
      <div
        role="alert"
        dir={isAr ? 'rtl' : 'ltr'}
        className="min-h-[50vh] w-full flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md rounded-[var(--smax-radius-lg)] border border-[var(--smax-border)] bg-[var(--smax-surface)] p-6 text-center space-y-4 shadow-[var(--smax-shadow-sm)]">
          <div className="mx-auto w-12 h-12 rounded-[var(--smax-radius-md)] bg-[var(--smax-danger-soft)] text-[var(--smax-danger)] flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-[var(--smax-text)]">
              {isAr ? 'حدث خطأ غير متوقع في هذه الشاشة' : 'An unexpected error occurred'}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--smax-text-muted)]">
              {isAr
                ? 'لا تقلق، بياناتك ومستنداتك وبطاقاتك محفوظة محلياً بأمان ولم يتم حذف أي شيء.'
                : 'Your documents, tasks, and flashcards remain safely stored locally.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-12 min-w-12 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[var(--smax-radius-md)] smax-accent-bg text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isAr ? 'إعادة تحميل' : 'Reload'}</span>
            </button>

            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-12 min-w-12 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[var(--smax-radius-md)] border border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text-secondary)] text-xs font-semibold hover:bg-[var(--smax-surface-subtle)] cursor-pointer"
            >
              <span>{isAr ? 'المحاولة مجدداً' : 'Try again'}</span>
            </button>

            {this.props.onGoHome && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  this.props.onGoHome?.();
                }}
                className="min-h-12 min-w-12 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[var(--smax-radius-md)] border border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text-secondary)] text-xs font-semibold hover:bg-[var(--smax-surface-subtle)] cursor-pointer"
              >
                <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isAr ? 'العودة للرئيسية' : 'Go Home'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
