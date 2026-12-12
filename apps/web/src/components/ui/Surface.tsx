import type { HTMLAttributes } from "react";

type SurfaceProps = HTMLAttributes<HTMLDivElement>;

export function GlassSurface({ className = "", ...props }: SurfaceProps) {
  return <div className={`nka-glass ${className}`.trim()} {...props} />;
}

export function GradientSurface({ className = "", ...props }: SurfaceProps) {
  return <div className={`nka-gradient-card ${className}`.trim()} {...props} />;
}
