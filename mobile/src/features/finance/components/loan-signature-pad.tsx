import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import ViewShot, { type CaptureOptions, type ViewShotRef } from 'react-native-view-shot';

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
}, ref) {
  const viewShotRef = useRef<ViewShotRef>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [size, setSize] = useState({ height: 180, width: 340 });

  const updateSize = (event: LayoutChangeEvent) => {
    const { height, width } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ height, width });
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
    <ViewShot ref={viewShotRef} options={captureOptions} style={{ backgroundColor, borderColor, borderRadius: 12, borderWidth: 1, overflow: 'hidden' }}>
      <View onLayout={updateSize} {...panResponder.panHandlers} style={{ backgroundColor, height: 180, width: '100%' }}>
        <Svg height={size.height} width={size.width}>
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
      </View>
    </ViewShot>
  );
});
