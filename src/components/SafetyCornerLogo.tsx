import React from 'react';

interface SafetyCornerLogoProps {
  className?: string;
  variant?: 'full' | 'icon';
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'custom';
  iconSizeClass?: string;
  dark?: boolean; // Set true for dark mode text
}

export function SafetyCornerLogo({
  className = '',
  variant = 'full',
  size = 'md',
  iconSizeClass = '',
  dark = false,
}: SafetyCornerLogoProps) {
  // Determine width and height classes based on size preset
  let widthClass = 'w-10 h-10';
  let textTitleClass = 'text-base';

  if (size === 'sm') {
    widthClass = 'w-8 h-8';
    textTitleClass = 'text-sm';
  } else if (size === 'md') {
    widthClass = 'w-11 h-11';
    textTitleClass = 'text-base';
  } else if (size === 'lg') {
    widthClass = 'w-16 h-16';
    textTitleClass = 'text-xl';
  } else if (size === 'xl') {
    widthClass = 'w-24 h-24';
    textTitleClass = 'text-2xl';
  } else if (size === 'custom' && iconSizeClass) {
    widthClass = iconSizeClass;
  }

  const textCyanClass = dark ? 'text-[#00E5FF]' : 'text-[#00B4CC]';
  const textWhiteOrGrayClass = dark ? 'text-white' : 'text-[#0A2540]';

  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      {/* Visual Logomark Icon - consumes the pixel-perfect /logo.svg */}
      <img
        src="/logo.svg"
        alt="Safety Corner 360 Logo"
        className={`${widthClass} shrink-0 object-contain transition-transform duration-200 hover:scale-105`}
        referrerPolicy="no-referrer"
      />

      {/* Brand Text Stack (Displayed only in 'full' mode) */}
      {variant === 'full' && (
        <div className="flex flex-col leading-none text-left">
          <span 
            className={`font-sans font-extrabold uppercase tracking-[0.06em] ${textCyanClass} ${textTitleClass}`}
            style={{ fontWeight: 800 }}
          >
            Safety
          </span>
          <span 
            className={`font-sans font-black uppercase tracking-[0.08em] ${textTitleClass} mt-0.5`}
            style={{ fontWeight: 950 }}
          >
            <span className={textWhiteOrGrayClass}>Corner</span>
            <span className="text-[#FF6B00] ml-1">360</span>
          </span>
          <span className="text-[8px] font-mono font-bold text-slate-400 tracking-[0.14em] uppercase mt-1">
            Compliance Core
          </span>
        </div>
      )}
    </div>
  );
}
