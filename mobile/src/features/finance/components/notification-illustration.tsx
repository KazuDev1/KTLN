import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type NotificationIllustrationKind =
  | 'loan'
  | 'transaction'
  | 'security'
  | 'credit'
  | 'success'
  | 'alert'
  | 'system';

const SVG_BOX = { width: 24, height: 24, viewBox: '0 0 32 32' } as const;
const STROKE_COLOR = '#FFFFFF';
const ACCENT_COLOR = '#F5B73B';

export function getNotificationIllustrationKind(
  category: string,
  tone: string,
): NotificationIllustrationKind {
  if (tone === 'success' && category === 'loan') return 'success';
  if (category === 'loan') return 'loan';
  if (category === 'transaction') return 'transaction';
  if (category === 'security') return 'security';
  if (category === 'credit') return 'credit';
  if (category === 'alert' || tone === 'danger') return 'alert';
  return 'system';
}

export function getNotificationBadgeColor(
  category: string,
  tone: string,
  isDark: boolean,
): string {
  switch (tone) {
    case 'success':
      return isDark ? '#15803D' : '#16A34A';
    case 'danger':
      return isDark ? '#B91C1C' : '#DC2626';
    case 'warning':
      return isDark ? '#B45309' : '#D97706';
    default:
      if (category === 'system') {
        return isDark ? '#334155' : '#475569';
      }
      return isDark ? '#1D4ED8' : '#2563EB';
  }
}

/** Two-tone vector badge icon modeled after HDCAP's notification illustrations. */
export function NotificationIllustration({
  kind,
  badgeMarkColor = '#1D4ED8',
}: {
  kind: NotificationIllustrationKind;
  badgeMarkColor?: string;
}) {
  switch (kind) {
    case 'loan':
      return (
        <Svg {...SVG_BOX}>
          <Rect
            x="7"
            y="6"
            width="18"
            height="23"
            rx="3"
            fill={STROKE_COLOR}
            fillOpacity=".2"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
          />
          <Path d="M12 4h8v5h-8z" fill={STROKE_COLOR} />
          <Path d="M11 14h10M11 18h5" stroke={STROKE_COLOR} strokeWidth="1.8" strokeLinecap="round" />
          <Circle cx="21" cy="22" r="5" fill={ACCENT_COLOR} stroke={STROKE_COLOR} strokeWidth="1.2" />
          <Path
            d="m19 22 1.4 1.4 2.8-3"
            stroke={badgeMarkColor}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'security':
      return (
        <Svg {...SVG_BOX}>
          <Circle
            cx="16"
            cy="16"
            r="12"
            fill={STROKE_COLOR}
            fillOpacity=".18"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
          />
          <Circle cx="16" cy="12.5" r="4" fill={STROKE_COLOR} />
          <Path d="M8.5 25c.8-4.5 3.3-6.8 7.5-6.8s6.7 2.3 7.5 6.8" fill={STROKE_COLOR} />
          <Circle cx="24.5" cy="8" r="4.5" fill={ACCENT_COLOR} stroke={STROKE_COLOR} strokeWidth="1" />
          <Path
            d="m22.5 8 1.3 1.3 2.5-2.7"
            stroke={badgeMarkColor}
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'credit':
      return (
        <Svg {...SVG_BOX}>
          <Path d="M5 26h23" stroke={STROKE_COLOR} strokeWidth="1.7" strokeLinecap="round" />
          <Rect x="7" y="18" width="4" height="7" rx="1" fill={STROKE_COLOR} fillOpacity=".72" />
          <Rect x="14" y="14" width="4" height="11" rx="1" fill={STROKE_COLOR} fillOpacity=".85" />
          <Rect x="21" y="9" width="4" height="16" rx="1" fill={ACCENT_COLOR} />
          <Path
            d="m6 15 6-4 5 1 9-7M21 5h5v5"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'transaction':
      return (
        <Svg {...SVG_BOX}>
          <Rect
            x="5"
            y="7"
            width="22"
            height="16"
            rx="3"
            fill={STROKE_COLOR}
            fillOpacity=".2"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
          />
          <Path d="M5 13h22" stroke={STROKE_COLOR} strokeWidth="1.8" />
          <Path d="M9 18h7" stroke={STROKE_COLOR} strokeWidth="1.8" strokeLinecap="round" />
          <Circle cx="23" cy="22" r="5" fill={ACCENT_COLOR} stroke={STROKE_COLOR} strokeWidth="1.2" />
          <Path d="M21 22h4M23 20v4" stroke={badgeMarkColor} strokeWidth="1.4" strokeLinecap="round" />
        </Svg>
      );
    case 'success':
      return (
        <Svg {...SVG_BOX}>
          <Circle
            cx="16"
            cy="16"
            r="12"
            fill={STROKE_COLOR}
            fillOpacity=".18"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
          />
          <Path
            d="m10 16 4 4 8-9"
            stroke={STROKE_COLOR}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="m24 5 1.2 2.4 2.8.4-2 1.9.5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-1.9 2.8-.4L24 5Z"
            fill={ACCENT_COLOR}
          />
        </Svg>
      );
    case 'system':
      return (
        <Svg {...SVG_BOX}>
          <Path
            d="M5 14h6l14-6v16l-14-6H5z"
            fill={STROKE_COLOR}
            fillOpacity=".2"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <Path
            d="m10 18 3 9h5l-4-7M28 12l2-2M28 20l2 2"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <Circle cx="24" cy="8" r="3" fill={ACCENT_COLOR} />
        </Svg>
      );
    case 'alert':
    default:
      return (
        <Svg {...SVG_BOX}>
          <Path
            d="M7 22h18l-2.2-3.2v-6a6.8 6.8 0 0 0-13.6 0v6L7 22Z"
            fill={STROKE_COLOR}
            fillOpacity=".2"
            stroke={STROKE_COLOR}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <Path d="M13 25a3 3 0 0 0 6 0" stroke={STROKE_COLOR} strokeWidth="1.8" strokeLinecap="round" />
          <Circle cx="24" cy="8" r="4.5" fill={ACCENT_COLOR} />
          <Path d="M24 5.8v4.4M21.8 8h4.4" stroke={badgeMarkColor} strokeWidth="1.3" strokeLinecap="round" />
        </Svg>
      );
  }
}
