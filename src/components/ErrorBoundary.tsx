import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-white p-6 text-[#1D1D1F] dark:bg-black dark:text-[#F5F5F7]">
          <div className="w-full max-w-md rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] p-6 shadow-xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]">
            <h2 className="font-display text-lg font-semibold">Something went wrong</h2>
            <p className="mt-2 text-sm text-[#6E6E73] dark:text-[#98989D]">
              Gallery encountered an unexpected error while syncing or loading your library.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 h-9 rounded-lg bg-[#007AFF] px-4 text-xs font-medium text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
            >
              Reload Gallery
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
