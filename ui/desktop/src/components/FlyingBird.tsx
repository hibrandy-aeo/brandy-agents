import { Goose } from './icons/Goose';
import { cn } from '../utils';

interface FlyingBirdProps {
  className?: string;
}

export default function FlyingBird({ className = '' }: FlyingBirdProps) {
  return (
    <div className={cn('w-4 h-4', className)}>
      <Goose className="w-full h-full spark-pulse" />
    </div>
  );
}
