'use client';
// DEV ONLY: replayable unmasking with all three keys held.
import { useState } from 'react';
import { UnmaskSequence } from '@/components/escape/ending';

export function UnmaskPreview() {
  const [run, setRun] = useState(0);
  return <UnmaskSequence key={run} keys={{ 1: true, 2: true, 3: true }} onDone={() => setRun((r) => r + 1)} />;
}
