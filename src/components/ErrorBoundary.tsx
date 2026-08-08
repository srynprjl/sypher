// ErrorBoundary — if anything crashes at runtime, show a readable message with
// a reload button instead of a silently dead screen.
import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="grid h-full place-items-center p-6">
          <div className="card max-w-sm p-8 text-center">
            <h1 className="font-display text-lg font-bold text-ink">Something went wrong</h1>
            <p className="mt-2 break-words text-xs text-dim">{this.state.error.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="btn-primary mt-5 w-full"
            >
              Reload the app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
