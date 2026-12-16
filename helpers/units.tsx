// Offline unit conversion. Each unit is a factor to the base unit of its group; temperature is handled separately.
export type Unit = { id: string; label: string; f: number };
export const GROUPS: Record<string, { name: string; units: Unit[] }> = {
  length: { name: "Length", units: [
    { id: "m", label: "metre (m)", f: 1 }, { id: "km", label: "kilometre (km)", f: 1000 }, { id: "cm", label: "centimetre (cm)", f: 0.01 },
    { id: "mm", label: "millimetre (mm)", f: 0.001 }, { id: "in", label: "inch (in)", f: 0.0254 }, { id: "ft", label: "foot (ft)", f: 0.3048 },
    { id: "yd", label: "yard (yd)", f: 0.9144 }, { id: "mi", label: "mile (mi)", f: 1609.344 } ] },
  mass: { name: "Mass", units: [
    { id: "kg", label: "kilogram (kg)", f: 1 }, { id: "g", label: "gram (g)", f: 0.001 }, { id: "mg", label: "milligram (mg)", f: 1e-6 },
    { id: "t", label: "tonne (t)", f: 1000 }, { id: "lb", label: "pound (lb)", f: 0.45359237 }, { id: "oz", label: "ounce (oz)", f: 0.028349523125 } ] },
  area: { name: "Area", units: [
    { id: "m2", label: "m²", f: 1 }, { id: "cm2", label: "cm²", f: 1e-4 }, { id: "km2", label: "km²", f: 1e6 },
    { id: "ha", label: "hectare", f: 1e4 }, { id: "ft2", label: "ft²", f: 0.09290304 }, { id: "acre", label: "acre", f: 4046.8564224 } ] },
  volume: { name: "Volume", units: [
    { id: "l", label: "litre (L)", f: 1 }, { id: "ml", label: "millilitre (mL)", f: 0.001 }, { id: "m3", label: "m³", f: 1000 },
    { id: "gal", label: "US gallon", f: 3.785411784 }, { id: "ft3", label: "ft³", f: 28.316846592 } ] },
  pressure: { name: "Pressure", units: [
    { id: "pa", label: "pascal (Pa)", f: 1 }, { id: "kpa", label: "kPa", f: 1000 }, { id: "mpa", label: "MPa", f: 1e6 },
    { id: "bar", label: "bar", f: 1e5 }, { id: "atm", label: "atm", f: 101325 }, { id: "psi", label: "psi", f: 6894.757293168 } ] },
  energy: { name: "Energy", units: [
    { id: "j", label: "joule (J)", f: 1 }, { id: "kj", label: "kJ", f: 1000 }, { id: "cal", label: "calorie", f: 4.184 },
    { id: "kwh", label: "kWh", f: 3.6e6 }, { id: "ev", label: "eV", f: 1.602176634e-19 }, { id: "btu", label: "BTU", f: 1055.05585262 } ] },
  power: { name: "Power", units: [
    { id: "w", label: "watt (W)", f: 1 }, { id: "kw", label: "kW", f: 1000 }, { id: "mw", label: "MW", f: 1e6 }, { id: "hp", label: "horsepower", f: 745.69987158 } ] },
  speed: { name: "Speed", units: [
    { id: "ms", label: "m/s", f: 1 }, { id: "kmh", label: "km/h", f: 1 / 3.6 }, { id: "mph", label: "mph", f: 0.44704 }, { id: "kn", label: "knot", f: 0.514444 } ] },
  temp: { name: "Temperature", units: [{ id: "c", label: "°C", f: 1 }, { id: "f", label: "°F", f: 1 }, { id: "k", label: "K", f: 1 }] },
};

const toC = (v: number, u: string) => (u === "f" ? (v - 32) * 5 / 9 : u === "k" ? v - 273.15 : v);
const fromC = (c: number, u: string) => (u === "f" ? c * 9 / 5 + 32 : u === "k" ? c + 273.15 : c);

export function convert(group: string, from: string, to: string, value: number): number {
  const g = GROUPS[group];
  if (!g || !Number.isFinite(value)) return NaN;
  if (group === "temp") return fromC(toC(value, from), to);
  const a = g.units.find((u) => u.id === from), b = g.units.find((u) => u.id === to);
  return a && b ? (value * a.f) / b.f : NaN;
}
export const fmt = (n: number) => (!Number.isFinite(n) ? "–" : n !== 0 && (Math.abs(n) >= 1e9 || Math.abs(n) < 1e-4) ? n.toExponential(5) : String(Number(n.toPrecision(10))));
