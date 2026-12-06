import { stampPaths } from "@stampcard/shared";
import Svg, { G, Path, Polygon } from "react-native-svg";
import { BRAND } from "@/lib/theme";

const STAMP = stampPaths();

/** The brand mark: tilted perforated stamp with a rounded star (geometry shared with the web and icons). */
export function StampMark({
  size = 44,
  color,
  star = BRAND.coral,
  paper,
  outline,
  outlineWidth = 3,
}: {
  size?: number;
  color: string;
  star?: string;
  paper?: string;
  outline?: string;
  outlineWidth?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" style={{ overflow: "visible" }}>
      <G transform={`rotate(${STAMP.tilt} 32 32)`}>
        {outline && <Path d={STAMP.outer} fill={outline} stroke={outline} strokeWidth={outlineWidth * 2} strokeLinejoin="round" />}
        {paper && <Path d={STAMP.window} fill={paper} />}
        <Path d={STAMP.outer + STAMP.window} fill={color} fillRule="evenodd" />
        <Polygon points={STAMP.star} fill={star} stroke={star} strokeWidth={STAMP.starRound} strokeLinejoin="round" />
      </G>
    </Svg>
  );
}
