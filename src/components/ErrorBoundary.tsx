import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { extractFriendlyErrorMessage } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('LabPass ErrorBoundary caught:', error, info);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[#F4F7F7] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-[#DDE5E5] rounded-2xl p-6 text-center shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-[#FDECEC] text-[#B91C1C] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-[#112426]">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#526669] leading-relaxed">
              {extractFriendlyErrorMessage(this.state.error, 'An unexpected error occurred while loading LabPass.')}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0B6A6C] text-white text-sm font-medium hover:bg-[#085456] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload LabPass
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
