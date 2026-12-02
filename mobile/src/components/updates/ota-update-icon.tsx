import Svg, { Path, Rect } from 'react-native-svg';

type OtaUpdateIconProps = {
  size?: number;
  accentColor?: string;
  backgroundColor?: string;
  cloudFillColor?: string;
};

export function OtaUpdateIcon({
  size = 52,
  accentColor = '#1D4ED8',
  backgroundColor = 'rgba(29, 78, 216, 0.12)',
  cloudFillColor = '#FFFFFF',
}: OtaUpdateIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect width="64" height="64" rx="32" fill={backgroundColor} />
      <Path
        d="M18 42h27a9 9 0 0 0 0-18h-.7a13 13 0 0 0-24.8-1.4A9.8 9.8 0 0 0 18 42Z"
        fill={cloudFillColor}
        stroke={accentColor}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M32 14v21m-8-8 8 8 8-8"
        fill="none"
        stroke={accentColor}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M23 49h18" stroke={accentColor} strokeWidth="2.8" strokeLinecap="round" />
    </Svg>
  );
}
