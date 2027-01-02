/** 순서는 왼손 엄지, 왼손 검지~새끼, 오른손 검지~새끼. 1이 누름. 실제 플루트의 기본 운지표를 따른다 */
const FINGERINGS: Record<string, string> = {
  G4: "11110 0001",
  A4: "11100 0001",
  B4: "11000 0001",
  C5: "01000 0001",
  D5: "10110 1110",
  E5: "11110 1101",
};

const TABLE = Object.fromEntries(Object.entries(FINGERINGS).map(([pitch, keys]) => [pitch, [...keys.replace(" ", "")].map(Number)]));

/** 운지를 모르는 음은 시(B4)로 잡는다. 악보에 음을 더하면 위 표에도 더한다 */
export const fluteFingering = (pitch: string): readonly number[] => TABLE[pitch] ?? TABLE.B4;
