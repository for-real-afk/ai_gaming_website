'use client';
import { LazyMotion, MotionConfig } from 'framer-motion';

// Components import `m as motion` (the slim component); the features load here, after first paint.
// strict: a full `motion` import anywhere would throw in dev instead of silently re-adding ~30 KB.
const features = () => import('./motionFeatures').then((r) => r.default);

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
