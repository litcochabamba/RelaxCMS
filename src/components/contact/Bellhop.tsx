import { cn } from '../../utils/helpers';

export type BellhopPose = 'pointing' | 'walking' | 'hop' | 'stomp' | 'waving';

/**
 * El «botones» del hotel que guía el formulario de Contacto. Es un SVG con las
 * partes separadas (piernas, brazos, ojos) que se animan con las clases
 * `bh-*` de index.css según la pose. El saco toma el color del tema
 * (--brand-secondary) y los detalles, el dorado (--brand-accent).
 */
export default function Bellhop({
  pose,
  happy = false,
  className,
}: {
  pose: BellhopPose;
  happy?: boolean;
  className?: string;
}) {
  const ink = 'var(--brand-secondary)';
  const gold = 'var(--brand-accent)';
  return (
    <div className={cn('bh', `bh-${pose}`, className)}>
      <div className="bh-inner h-[170px] w-[120px]">
        <svg viewBox="0 0 120 170" width="120" height="170" aria-hidden="true">
          <ellipse cx="60" cy="164" rx="30" ry="5" fill="rgba(0,0,0,.14)" />
          <g className="bh-body">
            <g className="bh-limb bh-leg-l">
              <rect x="45" y="112" width="12" height="40" rx="5" fill="#2b2a26" />
              <ellipse cx="49" cy="154" rx="11" ry="6" fill="#141412" />
            </g>
            <g className="bh-limb bh-leg-r">
              <rect x="63" y="112" width="12" height="40" rx="5" fill="#2b2a26" />
              <ellipse cx="71" cy="154" rx="11" ry="6" fill="#141412" />
            </g>
            <g className="bh-limb bh-arm-l">
              <rect x="23" y="74" width="13" height="38" rx="6.5" fill={ink} />
              <circle cx="29.5" cy="113" r="6.5" fill="#f1c9a5" />
            </g>
            <rect x="33" y="68" width="54" height="54" rx="15" fill={ink} />
            <path d="M49 68 L60 82 L71 68 Z" fill="#f8f6f1" />
            <path d="M53 76 L60 80 L67 76 L67 84 L60 80 L53 84 Z" fill={gold} />
            <rect x="59" y="84" width="2" height="36" fill={gold} opacity=".55" />
            <circle cx="52" cy="92" r="2.4" fill={gold} />
            <circle cx="68" cy="92" r="2.4" fill={gold} />
            <circle cx="52" cy="104" r="2.4" fill={gold} />
            <circle cx="68" cy="104" r="2.4" fill={gold} />
            <g className="bh-limb bh-arm-r">
              <rect x="84" y="74" width="13" height="38" rx="6.5" fill={ink} />
              <circle cx="90.5" cy="113" r="6.5" fill="#f1c9a5" />
            </g>
            <circle cx="36" cy="48" r="5" fill="#e8b994" />
            <circle cx="84" cy="48" r="5" fill="#e8b994" />
            <circle cx="60" cy="46" r="24" fill="#f1c9a5" />
            <g className="bh-eyes">
              <circle cx="52" cy="45" r="3.2" fill="#22211e" />
              <circle cx="68" cy="45" r="3.2" fill="#22211e" />
            </g>
            <circle cx="46" cy="54" r="4" fill="#e89a8a" opacity=".45" />
            <circle cx="74" cy="54" r="4" fill="#e89a8a" opacity=".45" />
            <path
              d={happy ? 'M50 55 Q60 66 70 55' : 'M52 56 Q60 62 68 56'}
              stroke="#22211e"
              strokeWidth="2.4"
              fill="none"
              strokeLinecap="round"
            />
            <g transform="rotate(-9 60 22)">
              <rect x="41" y="12" width="38" height="18" rx="4" fill={ink} />
              <rect x="41" y="22" width="38" height="5" fill={gold} />
              <circle cx="60" cy="11" r="3" fill={gold} />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
