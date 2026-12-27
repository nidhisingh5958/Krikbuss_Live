import { cn } from '@/lib/cn';

interface TeamCrestProps {
  shortName: string;
  size?: 'sm' | 'md' | 'lg';
  accent?: boolean;
  className?: string;
}

export function TeamCrest({ shortName, size = 'md', accent = false, className }: TeamCrestProps) {
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-[11px]'
      : size === 'lg'
        ? 'h-12 w-12 text-sm'
        : 'h-10 w-10 text-xs';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md border font-mono font-semibold uppercase tracking-tight',
        accent
          ? 'border-pitch/45 bg-pitch-soft/50 text-pitch'
          : 'border-border-strong bg-surface-elevated text-text-primary',
        sizeClass,
        className,
      )}
    >
      {shortName.slice(0, 3)}
    </span>
  );
}
