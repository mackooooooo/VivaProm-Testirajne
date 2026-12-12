interface SectionEyebrowProps {
  label: string;
  centered?: boolean;
}

export function SectionEyebrow({ label, centered = false }: SectionEyebrowProps) {
  return (
    <div
      className={`inline-flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#F26522] ${
        centered ? 'justify-center' : ''
      }`}
    >
      <span className="inline-block w-5 h-[1.5px] bg-[#F26522]" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

interface SquareDotProps {
  color?: 'orange' | 'white';
}

/**
 * Renders the crisp architectural square period (.) at the end of uppercase Oswald display headlines.
 */
export function SquareDot({ color = 'orange' }: SquareDotProps) {
  return (
    <span
      className={`inline-block w-[0.19em] h-[0.19em] ml-[0.08em] align-baseline ${
        color === 'orange' ? 'bg-[#F26522]' : 'bg-[#FFFFFF]'
      }`}
      aria-hidden="true"
    />
  );
}
