import { R_E_KM } from "./constants";

const DEG = Math.PI / 180;

/**
 * Slant range from ground station to satellite on a spherical Earth.
 * d = sqrt((R_E + h)^2 − (R_E·cos ε)^2) − R_E·sin ε   [km]
 */
export function slantRangeKm(altitudeKm: number, elevationDeg: number): number {
  const e = elevationDeg * DEG;
  const r = R_E_KM + altitudeKm;
  const rc = R_E_KM * Math.cos(e);
  return Math.sqrt(r * r - rc * rc) - R_E_KM * Math.sin(e);
}
