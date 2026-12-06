import { memo, type CSSProperties } from 'react';
import { toRuns, type Raster } from './raster';

interface PixelArtProps {
  art: Raster;
  /** CSS width; height follows the raster's aspect ratio. */
  width?: number | string;
  className?: string;
  style?: CSSProperties;
  label?: string;
}

/**
 * Crisp pixel rendering of a Raster as SVG rects (no blur at any scale). Server- and client-safe.
 * Memoised: a scene is thousands of rects, and rasters are cached by reference, so re-renders of the
 * parent (HP drain, typewriter) skip them entirely.
 */
export const PixelArt = memo(function PixelArt({ art, width = '100%', className = '', style, label }: PixelArtProps) {
  const runs = toRuns(art);
  return (
    <svg
      viewBox={`0 0 ${art.w} ${art.h}`}
      width={width}
      className={`block h-auto ${className}`}
      style={{ imageRendering: 'pixelated', ...style }}
      shapeRendering="crispEdges"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {runs.map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.c} />
      ))}
    </svg>
  );
});
