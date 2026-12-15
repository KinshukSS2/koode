import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useKeyboardUp } from './ui';

const Palm = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <G transform={`translate(${x} ${y}) scale(${s})`}>
    <Path d="M-3 0 C-1 -30 4 -52 12 -74 L17 -72 C10 -50 6 -28 5 0 Z" fill="#170A2B" />
    <Path d="M14 -74 C2 -92 -18 -90 -30 -74 C-14 -80 0 -78 14 -70 C8 -62 -8 -58 -16 -44 C0 -54 12 -58 16 -68 C22 -56 34 -50 40 -36 C42 -54 32 -66 18 -72 C32 -78 46 -74 56 -62 C54 -80 34 -90 18 -78 C18 -92 26 -102 38 -104 C22 -108 10 -96 14 -74 Z" fill="#170A2B" />
  </G>
);

// Dusk on the highway: one cab, two people, two stops along the same road.
// It steps aside while someone types, so the form and its button fit above the keyboard.
export function RoadArt() {
  if (useKeyboardUp()) return <View style={{ height: 20 }} />;
  return (
    <View accessible accessibilityLabel="A cab with two people on a palm-lined road" style={{ width: '100%', aspectRatio: 390 / 210, maxHeight: 300, marginTop: 8 }}>
      <Svg width="100%" height="100%" viewBox="0 0 390 210" preserveAspectRatio="xMidYMax slice">
        <Circle cx={292} cy={92} r={46} fill="#FF7DA6" />
        <Path d="M-200 128 C-60 96 60 132 150 112 C240 92 320 120 590 100 V210 H-200 Z" fill="#48286F" />
        <Path d="M-200 150 C-20 128 120 156 230 138 C310 126 400 142 590 132 V210 H-200 Z" fill="#371D5A" />
        <Palm x={42} y={166} s={1.05} />
        <Palm x={84} y={164} s={0.72} />
        <Palm x={344} y={164} s={0.95} />
        <Rect x={-200} y={160} width={790} height={50} fill="#170A2B" />
        <Path d="M-200 186 H590" stroke="#F7E9F1" strokeWidth={3} strokeDasharray="22 16" />
        <G transform="translate(134 108)">
          <Ellipse cx={62} cy={70} rx={64} ry={5} fill="#0D0419" />
          <Path d="M4 62 C0 62 0 40 6 38 L24 34 L40 12 C42 9 45 8 49 8 H84 C88 8 91 10 94 13 L110 35 C120 37 126 42 126 50 V58 C126 61 124 62 121 62 Z" fill="#FFFFFF" />
          <Path d="M4 62 C0 62 1 50 3 49 H126 V58 C126 61 124 62 121 62 Z" fill="#E3D8EE" />
          <Path d="M31 34 L44 16 C45 14.500 47 14 49 14 H62 V34 Z M67 14 H83 C86 14 88 15 90 17 L102 34 H67 Z" fill="#2B1748" />
          <Circle cx={52} cy={25} r={5} fill="#FFD9C2" />
          <Path d="M44 34 C44 29 60 29 60 34 Z" fill="#CF1F58" />
          <Circle cx={78} cy={25} r={5} fill="#C98F6B" />
          <Path d="M70 34 C70 29 86 29 86 34 Z" fill="#48C3AA" />
          <Rect x={58} y={1} width={18} height={7} rx={2} fill="#FF7DA6" />
          <Circle cx={30} cy={62} r={11} fill="#0D0419" /><Circle cx={30} cy={62} r={5} fill="#C9BBDD" />
          <Circle cx={98} cy={62} r={11} fill="#0D0419" /><Circle cx={98} cy={62} r={5} fill="#C9BBDD" />
          <Rect x={120} y={43} width={6} height={5} rx={2} fill="#FFE9A8" />
        </G>
      </Svg>
    </View>
  );
}
