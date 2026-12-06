import type { Metadata } from 'next';
import { SolutionCreation } from '@/components/solutions/SolutionCreation';

export const metadata: Metadata = { title: 'Solutions' };

export default function SolutionsPage() {
  return <SolutionCreation />;
}
