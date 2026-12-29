import { Goose } from './icons/Goose';
import { cn } from '../utils';

interface GooseLogoProps {
  className?: string;
  size?: 'default' | 'small';
  hover?: boolean;
}

export default function GooseLogo({
  className = '',
  size = 'default',
  hover = true,
}: GooseLogoProps) {
  return (
    <Goose
      className={cn(
        size === 'small' ? 'w-8 h-8' : 'w-16 h-16',
        hover && 'transition-transform duration-300 hover:-translate-y-0.5 hover:translate-x-0.5',
        className
      )}
    />
  );
}
