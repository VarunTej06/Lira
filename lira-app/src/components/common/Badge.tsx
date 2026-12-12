import { STATUS_META } from '../../utils/status';
import type React from 'react';
import { PALETTE } from '../../theme/palette';
import { toneStyle } from '../../utils/tone';

interface BadgeProps {
  label: string;
  color?: string;
  bgColor?: string;
  size?: 'sm' | 'md';
  className?: string;
}

const Badge: React.FC<BadgeProps> = ({
  label,
  color = PALETTE.textStrong,
  bgColor = PALETTE.border,
  size = 'sm',
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center font-semibold rounded-full ${
        size === 'sm' ? 'px-2 py-0.5 text-2xs' : 'px-3 py-1 text-xs'
      } ${className}`}
      style={toneStyle(color, bgColor)}
    >
      {label}
    </span>
  );
};

interface StatusBadgeProps {
  status: string;
  /** The words to show when the status is not one Lira knows (a custom column) and the raw id would read badly. */
  label?: string;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label, size = 'sm' }) => {
  const meta = (STATUS_META as Record<string, { label: string; color: string; bg: string }>)[status];
  const config = meta ? { label: meta.label, color: meta.color, bgColor: meta.bg } : { label: label ?? status, color: PALETTE.textStrong, bgColor: PALETTE.border };
  return <Badge label={config.label} color={config.color} bgColor={config.bgColor} size={size} />;
};
