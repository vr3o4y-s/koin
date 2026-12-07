"use client"; // Error boundaries must be Client Components

/**
 * Last resort when the root layout itself fails. It replaces the whole document, so it can't
 * rely on the app's CSS or fonts: plain inline styles in the pond colours.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#13293f",
          color: "#eef5fa",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <title>Something went wrong · Koin</title>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
          <p style={{ color: "#a9c1d6" }}>Koin couldn&apos;t load. Check your connection and try again.</p>
          <button
            onClick={() => retry()}
            style={{
              marginTop: 12,
              padding: "10px 18px",
              border: 0,
              background: "#c24e0c",
              color: "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
