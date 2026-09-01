'use client';

/**
 * Last-resort boundary: catches failures in the root layout itself.
 *
 * That means it renders its own `<html>` and cannot rely on anything the design
 * system provides — no Tailwind, no CSS variables, no fonts. Everything here is
 * inline and self-contained, including the mark, because a stylesheet that
 * failed to load is one of the things that could have put someone here.
 *
 * The one concession to polish that is worth making: a `<style>` block with a
 * `prefers-color-scheme` query, so a crash on a dark-mode device is not a
 * full-brightness white flash. It is the only place in the app where a colour
 * is written twice by hand rather than resolved from a token, and the reason is
 * that tokens are exactly what is unavailable here.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Something went wrong</title>
        <style
          dangerouslySetInnerHTML={{
            __html: `
              :root { color-scheme: light dark;
                --bg:#fdfcfa; --fg:#14181a; --dim:#5a6367;
                --brand:#12564f; --on-brand:#fdfcfa; --line:#e5e2dc; }
              @media (prefers-color-scheme: dark) {
                :root { --bg:#0e1517; --fg:#f2f0ea; --dim:#9aa4a8;
                        --brand:#2f9c8e; --on-brand:#06231f; --line:#1e2a2d; }
              }
              * { box-sizing: border-box; }
              body { margin:0; padding:1rem; min-height:100dvh; display:flex;
                align-items:center; justify-content:center;
                background:var(--bg); color:var(--fg);
                font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
                -webkit-font-smoothing: antialiased; }
              .card { max-width:28rem; text-align:center; }
              h1 { font-size:1.5rem; font-weight:700; margin:1.25rem 0 0;
                letter-spacing:-0.02em; }
              p { margin:.75rem 0 0; color:var(--dim); line-height:1.55; }
              .ref { margin-top:1rem; font-size:.75rem; font-family:ui-monospace,monospace;
                color:var(--dim); border:1px solid var(--line);
                border-radius:.5rem; padding:.4rem .6rem; display:inline-block; }
              button { margin-top:1.5rem; padding:.7rem 1.4rem; border:none;
                border-radius:.6rem; background:var(--brand); color:var(--on-brand);
                font-size:.9rem; font-weight:600; cursor:pointer; font-family:inherit; }
              button:hover { opacity:.92; }
              button:focus-visible { outline:2px solid var(--brand); outline-offset:3px; }
            `,
          }}
        />
      </head>
      <body>
        <div className="card">
          {/* The same tipped-over basket the in-app error boundary shows,
              inlined because no component tree is available here. */}
          <svg
            viewBox="0 0 160 130"
            width="150"
            height="122"
            fill="none"
            aria-hidden="true"
            style={{ display: 'block', margin: '0 auto' }}
          >
            <ellipse cx="80" cy="118" rx="46" ry="6" fill="currentColor" opacity="0.06" />
            <g transform="rotate(-14 80 76)" opacity="0.5">
              <path
                d="M38 52h84l-7.4 50a11 11 0 0 1-10.9 9.4H56.3A11 11 0 0 1 45.4 102L38 52Z"
                stroke="currentColor"
                strokeWidth="3"
              />
              <path
                d="M50 52v-7a16 16 0 0 1 32 0"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
            <circle cx="122" cy="102" r="8" stroke="currentColor" strokeWidth="2.5" opacity="0.4" />
            <circle cx="138" cy="112" r="5" stroke="currentColor" strokeWidth="2" opacity="0.3" />
          </svg>

          <h1>The application failed to start</h1>
          <p>
            Please reload the page. If this keeps happening, the service may be temporarily
            unavailable — nothing you were doing has been lost.
          </p>

          {error.digest && <p className="ref">Reference {error.digest}</p>}

          <button type="button" onClick={reset}>
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
