import Svg,{ Circle, Path, Rect } from 'react-native-svg';

type FilledTabIconName = 'account' | 'chart' | 'contracts' | 'credit' | 'home' | 'loans' | 'notifications' | 'receipt' | 'wallet';

export function FilledTabIcon({
  backgroundColor,
  color,
  name,
  size,
}: {
  backgroundColor: any;
  color: any;
  name: FilledTabIconName;
  size: number;
}) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 24 24" width={size}>
      {name === 'home' ? (
        <>
          <Rect fill={color} height="9" rx="1.8" width="9" x="2.5" y="2.5" />
          <Rect fill={color} height="9" rx="1.8" width="9" x="12.5" y="2.5" />
          <Rect fill={color} height="9" rx="1.8" width="9" x="2.5" y="12.5" />
          <Rect fill={color} height="9" rx="1.8" width="9" x="12.5" y="12.5" />
        </>
      ) : null}

      {name === 'wallet' ? (
        <>
          <Rect fill={color} height="17" rx="2.4" width="20" x="2" y="3.5" />
          <Rect fill={backgroundColor} height="1.5" rx="0.75" width="12" x="5" y="7" />
          <Rect fill={backgroundColor} height="1.5" rx="0.75" width="5" x="5" y="16" />
          <Rect fill={backgroundColor} height="1.5" rx="0.75" width="3" x="5" y="18.5" />
          <Circle cx="17.5" cy="13" fill={backgroundColor} r="1.5" />
        </>
      ) : null}

      {name === 'chart' ? (
        <>
          <Rect fill={color} height="8" rx="1" width="3.2" x="3" y="12" />
          <Rect fill={color} height="12" rx="1" width="3.2" x="9" y="8" />
          <Rect fill={color} height="16" rx="1" width="3.2" x="15" y="4" />
          <Path d="M2.5 20.5H21" stroke={color} strokeLinecap="round" strokeWidth="1.8" />
          <Path d="m4 9 5-3 4 1 6-5" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
          <Path d="M16.5 2H19v2.5" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
        </>
      ) : null}

      {name === 'receipt' ? (
        <>
          <Path d="M5 2.5h14v19l-2.3-1.6-2.4 1.6-2.3-1.6-2.4 1.6-2.3-1.6L5 21.5v-19Z" fill={color} />
          <Path d="M8 8h5M8 11h4" stroke={backgroundColor} strokeLinecap="round" strokeWidth="1.5" />
          <Path d="m14.5 15 1.3 1.3 2.5-2.7" stroke={backgroundColor} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
        </>
      ) : null}

      {name === 'contracts' ? (
        <>
          <Path d="M6.5 2.5h8.2L19.5 7.3v12.2a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z" fill={color} />
          <Path d="M14.2 2.5v4a1.2 1.2 0 0 0 1.2 1.2h4.1" fill={backgroundColor} fillOpacity={0.35} />
          <Path d="M8 11.2h8M8 14.4h5.5" stroke={backgroundColor} strokeLinecap="round" strokeWidth="1.6" />
          <Path d="m14.6 17.5 1.1 1.1 2.4-2.5" stroke={backgroundColor} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" />
        </>
      ) : null}

      {name === 'account' ? (
        <>
          <Circle cx="12" cy="12" fill={color} r="10" />
          <Circle cx="12" cy="9" fill={backgroundColor} r="3" />
          <Path d="M6.8 18.5c.6-2.7 2.6-4.2 5.2-4.2s4.6 1.5 5.2 4.2a8 8 0 0 1-10.4 0Z" fill={backgroundColor} />
        </>
      ) : null}

      {name === 'credit' ? (
        <>
          <Circle cx="12" cy="12" fill={color} r="10" />
          <Circle cx="12" cy="12" fill={backgroundColor} r="6.8" />
          <Path d="M12 7v1.5m5.5 3.5H16M12 15.5V17m-5.5-5.5H8" stroke={color} strokeLinecap="round" strokeWidth="1.4" />
          <Path d="m12 12 3.3-3.3" stroke={color} strokeLinecap="round" strokeWidth="1.8" />
          <Circle cx="12" cy="12" fill={color} r="1.3" />
        </>
      ) : null}

      {name === 'loans' ? (
        <>
          <Rect fill={color} height="16" rx="2.5" width="20" x="2" y="4" />
          <Circle cx="12" cy="12" fill={backgroundColor} r="4" />
          <Path d="M12 9.5v5m1.5-3.8c-.4-.7-2.7-.7-3 0-.4 1.2 3 .8 3 2.1 0 1.1-2.5 1.3-3.2.2" stroke={color} strokeLinecap="round" strokeWidth="1.2" />
          <Circle cx="5" cy="8" fill={backgroundColor} r="0.8" />
          <Circle cx="19" cy="16" fill={backgroundColor} r="0.8" />
        </>
      ) : null}

      {name === 'notifications' ? (
        <>
          <Path d="M18.3 9.5c0-3.4-2.1-5.7-5.1-6.2V2.5a1.2 1.2 0 0 0-2.4 0v.8c-3 .5-5.1 2.8-5.1 6.2 0 5.8-2.2 6.4-2.2 7.8h17c0-1.4-2.2-2-2.2-7.8Z" fill={color} />
          <Path d="M9.2 20c.5 1.1 1.4 1.6 2.8 1.6s2.3-.5 2.8-1.6" stroke={color} strokeLinecap="round" strokeWidth="1.8" />
          <Path d="M8 9.5c0-2.2 1.2-3.6 3.2-4" stroke={backgroundColor} strokeLinecap="round" strokeWidth="1.3" />
        </>
      ) : null}
    </Svg>
  );
}
