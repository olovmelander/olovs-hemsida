import { fitLine } from './exact-class-sdf.mjs';

// Both players fit the same core ways. Keep this drawing operation separate
// from the surface classes used to bake forest and water coverage.
export const fittedTransportLine = line => line.length > 2
  ? fitLine(line, { cornerDeg: 60, chordError: 0.05 }) : line;
