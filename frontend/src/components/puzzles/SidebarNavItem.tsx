import { useRef } from 'react';
import type { ComponentType } from 'react';
import { haptic } from '../../lib/haptic';
import { playFx } from './fx';
import { cx } from './ui';

interface Props {
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string; 'aria-hidden'?: boolean }>;
  label: string;
  active?: boolean;
  onClick?: () => void;
}

/**
 * Styling for one entry of your existing vertical sidebar. Swap it in for each
 * current nav button; the order, routes and handlers stay yours.
 */
export function SidebarNavItem({ icon: Icon, label, active = false, onClick }: Props) {
  const iconRef = useRef<HTMLSpanElement>(null);
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        haptic('tap');
        playFx(iconRef.current, 'bounce');
        onClick?.();
      }}
      className="cl-focus group relative flex h-11 w-11 items-center justify-center rounded-[14px] [-webkit-tap-highlight-color:transparent]"
    >
      {active && <span aria-hidden="true" className="absolute -left-[13px] h-5 w-[3px] rounded-r-full bg-[#A855F7] md:-left-[14px]" />}
      <span
        aria-hidden="true"
        className={cx(
          'absolute inset-0 rounded-[14px] transition-[background-color,box-shadow,transform] duration-150 group-active:scale-90 motion-reduce:group-active:scale-100',
          active
            ? 'bg-[linear-gradient(135deg,#873FFF,#A855F7)] shadow-[0_10px_24px_-8px_rgba(135,63,255,0.9)]'
            : 'group-hover:bg-white/5',
        )}
      />
      <span
        ref={iconRef}
        className={cx(
          'relative transition-[color,transform] duration-150 group-hover:scale-110 motion-reduce:group-hover:scale-100',
          active ? 'text-white' : 'text-[#9C95BD] group-hover:text-[#F5F3FF]',
        )}
      >
        <Icon size={22} strokeWidth={active ? 2.2 : 1.9} aria-hidden={true} />
      </span>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 translate-x-1 whitespace-nowrap rounded-lg border border-[#873FFF]/30 bg-[#1B1933] px-2.5 py-1.5 text-xs font-medium text-[#F5F3FF] opacity-0 shadow-[0_12px_30px_-12px_rgba(0,0,0,0.9)] transition-[opacity,transform] duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
      >
        {label}
      </span>
    </button>
  );
}
