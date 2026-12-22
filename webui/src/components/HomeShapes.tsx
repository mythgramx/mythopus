const SHAPES = ["triangle", "orb", "cube", "hexagon", "ring"] as const;

/**
 * Decorative depth layer behind the home prompt box. Positions, materials and
 * drift animations live in `features/home.css`; this only mounts the elements.
 */
export function HomeShapes() {
  return (
    <div className="home-shapes" aria-hidden="true">
      {SHAPES.map((shape) => (
        <span key={shape} className={`home-shape home-shape-${shape}`} />
      ))}
    </div>
  );
}
