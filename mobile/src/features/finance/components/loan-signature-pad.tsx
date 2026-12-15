import { useResponsive } from '@/hooks/use-responsive';
import { getSignaturePadHeight } from '@/theme/responsive';
import { modernBankingColors } from '@/theme/tokens';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { PanResponder, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg,{ Path } from 'react-native-svg';
import ViewShot,{ type CaptureOptions, type ViewShotRef } from 'react-native-view-shot';

export type LoanSignaturePadHandle = {
  clear: () => void;
  capture: () => Promise<string>;
  hasSignature: () => boolean;
};

type Point = { x: number; y: number };
type Stroke = Point[];

type LoanSignaturePadProps = {
  backgroundColor: string;
  borderColor: string;
  strokeColor: string;
  height?: number;
  placeholder?: string;
  placeholderColor?: string;
};

const captureOptions: CaptureOptions = {
  format: 'png',
  quality: 1,
  result: 'data-uri',
};

export const LoanSignaturePad = forwardRef<LoanSignaturePadHandle, LoanSignaturePadProps>(function LoanSignaturePad({
  backgroundColor,
  borderColor,
  strokeColor,
  height,
  placeholder,
  placeholderColor,
}, ref) {
  const responsive = useResponsive();
  const resolvedHeight = height ?? getSignaturePadHeight(responsive);
  const viewShotRef = useRef<ViewShotRef>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [measuredWidth, setMeasuredWidth] = useState(0);

  const updateSize = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width > 0 && Math.abs(width - measuredWidth) > 1) {
      setMeasuredWidth(width);
    }
  };

  const beginStroke = (point: Point) => {
    const next = [...strokesRef.current, [point]];
    strokesRef.current = next;
    setStrokes(next);
  };

  const appendPoint = (point: Point) => {
    const current = strokesRef.current;
    if (!current.length) return;
    const next = current.map((stroke, index) => index === current.length - 1 ? [...stroke, point] : stroke);
    strokesRef.current = next;
    setStrokes(next);
  };

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => beginStroke({ x: event.nativeEvent.locationX, y: event.nativeEvent.locationY }),
    onPanResponderMove: (event) => appendPoint({ x: event.nativeEvent.locationX, y: event.nativeEvent.locationY }),
  })).current;

  useImperativeHandle(ref, () => ({
    clear: () => {
      strokesRef.current = [];
      setStrokes([]);
    },
    capture: async () => {
      const result = await viewShotRef.current?.capture?.();
      if (!result) throw new Error('SIGNATURE_CAPTURE_FAILED');
      return result;
    },
    hasSignature: () => strokesRef.current.length > 0,
  }), []);

  return (
    <ViewShot ref={viewShotRef} options={captureOptions} style={{ backgroundColor, borderColor, borderRadius: 10, borderWidth: 1, overflow: 'hidden', width: '100%' }}>
      <View onLayout={updateSize} {...panResponder.panHandlers} style={{ backgroundColor, height: resolvedHeight, width: '100%', position: 'relative' }}>
        {strokes.length === 0 ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: 0.6,
            }}
          >
            <View style={{ alignItems: 'center', gap: 6, width: '65%' }}>
              <Text style={{ color: placeholderColor ?? modernBankingColors.textMuted, fontSize: 12, fontWeight: '500' }}>
                {placeholder ?? 'Ký tên tại đây'}
              </Text>
              <View
                style={{
                  borderBottomColor: placeholderColor ?? modernBankingColors.border,
                  borderBottomWidth: 1,
                  borderStyle: 'dashed',
                  maxWidth: 140,
                  width: '100%',
                }}
              />
            </View>
          </View>
        ) : null}
        {measuredWidth > 0 ? (
          <Svg height={resolvedHeight} width={measuredWidth}>
            {strokes.map((stroke, index) => (
              <Path
                key={index}
                d={stroke.map((point, pointIndex) => `${pointIndex === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')}
                fill="none"
                stroke={strokeColor}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={3}
              />
            ))}
          </Svg>
        ) : null}
      </View>
    </ViewShot>
  );
});
