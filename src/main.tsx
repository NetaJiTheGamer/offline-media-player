import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "12px",
            padding: "24px",
            background: "#0a0a0a",
            color: "#f4f4f4",
            fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
            textAlign: "center",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "18px" }}>Playback Interface Recovery</h2>
          <p style={{ margin: 0, maxWidth: "520px", fontSize: "13px", color: "#a3a3a3" }}>
            {this.state.error.message || "An unexpected UI error occurred."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: "9px 18px",
              borderRadius: "999px",
              border: "1px solid #333",
              background: "#ffffff",
              color: "#000000",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Reload VMP
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
