import { RankTierId } from '../types';
import { RANK_TIERS } from '../utils/progression';

interface RankBadgeProps {
  tierId: RankTierId;
  size?: 'sm' | 'md' | 'lg';
}

export function RankBadge({ tierId, size = 'sm' }: RankBadgeProps) {
  const tier = RANK_TIERS.find((t) => t.id === tierId) || RANK_TIERS[0];
  const px = size === 'lg' ? 56 : size === 'md' ? 38 : 30;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Outer Tactical Shield */}
      <path
        d="M24 3L41 10.5V24.5C41 34.4 33.6 41.8 24 45C14.4 41.8 7 34.4 7 24.5V10.5L24 3Z"
        fill="#0D1119"
        stroke={tier.primaryColor}
        strokeWidth="2.4"
      />
      {/* Inner Chamfer Frame */}
      <path
        d="M24 7.5L36.5 13V24C36.5 31.6 31 37.5 24 40.2C17 37.5 11.5 31.6 11.5 24V13L24 7.5Z"
        fill={tier.badgeBg}
        stroke={tier.accentColor}
        strokeWidth="1.2"
      />

      {/* Rank-specific Insignia */}
      {tierId === 'bronze' && (
        <path
          d="M17 24L24 18.5L31 24L24 29.5L17 24Z"
          fill={tier.primaryColor}
        />
      )}

      {tierId === 'silver' && (
        <>
          <path d="M16 20L24 14.5L32 20V24L24 18.5L16 24V20Z" fill={tier.primaryColor} />
          <path d="M16 26.5L24 21L32 26.5V30.5L24 25L16 30.5V26.5Z" fill={tier.primaryColor} />
        </>
      )}

      {tierId === 'gold' && (
        <>
          <path
            d="M24 13.5L26.8 19.6L33.4 20.3L28.4 24.7L29.8 31.2L24 27.9L18.2 31.2L19.6 24.7L14.6 20.3L21.2 19.6L24 13.5Z"
            fill={tier.primaryColor}
          />
          <path d="M16 34.5L24 30.5L32 34.5" stroke={tier.primaryColor} strokeWidth="2" strokeLinecap="square" />
        </>
      )}

      {tierId === 'platinum' && (
        <>
          <path d="M24 12L33 22.5L24 33L15 22.5L24 12Z" fill={tier.primaryColor} fillOpacity="0.28" stroke={tier.primaryColor} strokeWidth="2" />
          <path d="M24 16.5L29 22.5L24 28.5L19 22.5L24 16.5Z" fill={tier.primaryColor} />
        </>
      )}

      {tierId === 'diamond' && (
        <>
          <path d="M15 19L19.5 13.5H28.5L33 19L24 34L15 19Z" fill={tier.primaryColor} fillOpacity="0.25" stroke={tier.primaryColor} strokeWidth="2" />
          <path d="M15 19H33M19.5 13.5L24 34L28.5 13.5" stroke={tier.primaryColor} strokeWidth="1.4" />
        </>
      )}

      {tierId === 'heroic' && (
        <>
          <path d="M12 18L19 23L24 12L29 23L36 18L32.5 32.5H15.5L12 18Z" fill={tier.primaryColor} />
          <path d="M17 35.5H31" stroke="#00E5FF" strokeWidth="2.2" />
        </>
      )}

      {tierId === 'grandmaster' && (
        <>
          <path d="M11 17L18.5 22L24 10.5L29.5 22L37 17L33 32H15L11 17Z" fill="#00E5FF" stroke="#FF2A55" strokeWidth="1.4" />
          <circle cx="24" cy="24" r="3" fill="#FF2A55" />
          <path d="M15.5 35.5L24 32.5L32.5 35.5" stroke="#E2E8F0" strokeWidth="2" />
        </>
      )}
    </svg>
  );
}
