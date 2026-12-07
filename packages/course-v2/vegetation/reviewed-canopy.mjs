// Nonnegative cells are withheld from the stand compiler. Ordinary labels
// identify accepted detector crowns. Reserved values keep the reason for
// withholding a cell without changing the existing Int32 raster format.
export const SURVEYED_OR_SPARSE = 1 << 30;
export const UNRESOLVED_CANOPY = 0x7ffffffe;
export const CONFLICTING_CANOPY = 0x7ffffffd;
export const OPEN_GROUND = 0x7fffffff;
export const VERIFIED_STAND = -0x80000000;
