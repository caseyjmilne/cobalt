export default function Page({ breakpoint }) {
  return (
    <>
      <style>{`
        body { margin: 0; font-family: system-ui, sans-serif; }
        .page { padding: 40px; }
        .page h1 { font-size: 48px; margin: 0 0 12px; }
        @media (max-width: 800px) { .page h1 { font-size: 32px; } }
        @media (max-width: 480px) { .page { padding: 20px; } .page h1 { font-size: 24px; } }
      `}</style>
      <div className="page">
        <h1>Hello World</h1>
        <p>{breakpoint.label} · {breakpoint.width}px</p>
      </div>
    </>
  );
}
