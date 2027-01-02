import type { Style } from './specs';

// What makes each vehicle feel different. All tunable; specs.ts keeps size, mass and engine.
export interface Handling {
  perk: string;     // shown on the HUD
  power: number;    // multiplies engineForce
  brake: number;    // braking, m/s²
  offRoad: number;  // grip and power kept off the road (1 = loses nothing)
  climb: number;    // extra engine force uphill
  fade: number;     // share of power lost near top speed
  response: number; // how fast the steering follows your input
  corner: number;   // bikes only: hardest cornering, m/s² (also sets the lean)
}

// TypeScript note: Record<Style, Handling> makes the compiler insist on all six.
export const HANDLING: Record<Style, Handling> = {
  truck:{perk:'Loaded goods carrier',power:1,brake:4.1,offRoad:.69,climb:.84,fade:.64,response:3.1,corner:3.3},
  bus:{perk:'Long wheelbase hill coach',power:1,brake:4.65,offRoad:.62,climb:.63,fade:.58,response:3.7,corner:3.65},
  pickup:    { perk: 'Hill hauler: strong climbing', power: 1,    brake: 5,   offRoad: 0.85, climb: 0.9, fade: 0.35, response: 10, corner: 0 },
  coupe:     { perk: 'Road rocket: top speed and brakes', power: 1, brake: 8,   offRoad: 0.55, climb: 0,   fade: 0.2,  response: 14, corner: 0 },
  offroad:   { perk: 'Goes anywhere: no off-road penalty', power: 1, brake: 5,  offRoad: 1,    climb: 0.6, fade: 0.45, response: 9,  corner: 0 },
  adventure: { perk: 'All-rounder: confident off road', power: 0.95, brake: 6.5, offRoad: 0.95, climb: 0.4, fade: 0.35, response: 9,  corner: 8 },
  naked:     { perk: 'Corner carver: quickest, leans hardest', power: 0.7, brake: 7.5, offRoad: 0.55, climb: 0, fade: 0.25, response: 12, corner: 10.5 },
  cruiser:   { perk: 'Steady tourer: calm, smooth pull', power: 0.8, brake: 5.5, offRoad: 0.65, climb: 0.5, fade: 0.2,  response: 6,  corner: 7 },
};
