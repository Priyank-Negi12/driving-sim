export const VEHICLE_SCALE = 0.8;
// Original vehicles: names, shapes and numbers are our own. Keys 1-6 choose them.
export type Style = 'pickup' | 'coupe' | 'offroad' | 'adventure' | 'naked' | 'cruiser' | 'truck' | 'bus';
export interface VehicleSpec {
  name: string;
  style: Style;
  heavy?: boolean;
  tuned?: boolean;
  bike: boolean;
  color: number;
  mass: number;          // kg
  halfSize: { x: number; y: number; z: number };
  wheelRadius: number;
  wheelbase: number;     // distance between front and rear axles, m
  engineForce: number;   // newtons per driven wheel
  allWheelDrive: boolean;
  maxSpeed: number;      // m/s
  maxSteer: number;      // radians
  grip: number;
  stiffness: number;     // suspension
}

const car = { bike: false, maxSteer: 0.55, allWheelDrive: false };
const bike = { bike: true, allWheelDrive: false, maxSteer: 0.5, halfSize: { x: 0.45, y: 0.3, z: 1.05 }, stiffness: 30 };

export const VEHICLES: VehicleSpec[] = [
  // 2022 Hilux double cab: 1.86 m wide, 5.32 m long, 3.09 m wheelbase.
  { ...car, name: 'Porter pickup', style: 'pickup', color: 0x8e1f24, mass: 2100,
    halfSize: { x: 0.93, y: 0.38, z: 2.66 }, wheelRadius: 0.4, wheelbase: 3.09,
    engineForce: 2800, allWheelDrive: true, maxSpeed: 44, grip: 2.3, stiffness: 26 },
  // 2025 M4 Competition: 1.88 m wide, 4.79 m long, 2.86 m wheelbase, 1.39 m tall.
  { ...car, name: 'Dart coupe', style: 'coupe', color: 0xe9e4dc, mass: 1730,
    halfSize: { x: 0.94, y: 0.28, z: 2.4 }, wheelRadius: 0.36, wheelbase: 2.86,
    engineForce: 5600, maxSpeed: 70, grip: 2.9, stiffness: 42 },
  // Wrangler Unlimited: 1.89 m wide, 4.88 m long, 3.01 m wheelbase, 33" tyres.
  { ...car, name: 'Himachal hill taxi', style: 'offroad', color: 0xeeeae1, mass: 2300,
    halfSize: { x: 0.945, y: 0.4, z: 2.44 }, wheelRadius: 0.42, wheelbase: 3.01,
    engineForce: 3000, allWheelDrive: true, maxSpeed: 40, grip: 2.4, stiffness: 20 },
  // R 1300 GS: 1.51 m wheelbase, ~240 kg.
  { ...bike, name: 'Nomad adventure', style: 'adventure', color: 0x59616b, mass: 240,
    wheelRadius: 0.36, wheelbase: 1.51, engineForce: 900, maxSpeed: 39, grip: 2.3, stiffness: 26 },
  // Z900: 1.46 m wheelbase, ~210 kg, 17" wheels.
  { ...bike, name: 'Falcon streetfighter', style: 'naked', color: 0x46b52a, mass: 210,
    wheelRadius: 0.3, wheelbase: 1.46, engineForce: 1600, maxSpeed: 47, grip: 2.7, stiffness: 30 },
  // Continental GT 650: 1.40 m wheelbase, ~198 kg, 18" wheels.
  { ...bike, name: 'Drifter cruiser', style: 'cruiser', color: 0xd9541e, mass: 198,
    wheelRadius: 0.33, wheelbase: 1.4, engineForce: 900, maxSpeed: 36, grip: 2.2, stiffness: 26 },
  { ...car, heavy:true, name:'Sutlej cargo truck', style:'truck', color:0x10888b, mass:16000,
    halfSize:{x:1.24,y:.47,z:4.15}, wheelRadius:.52,wheelbase:4.7,
    engineForce:16600,maxSpeed:23,maxSteer:.66,grip:2.05,stiffness:34 },
  { ...car, heavy:true, name:'Himalayan Express bus', style:'bus', color:0x13764e, mass:11500,
    halfSize:{x:1.25,y:.45,z:5.25},wheelRadius:.49,wheelbase:5.65,
    engineForce:13700,maxSpeed:26,maxSteer:.69,grip:2.15,stiffness:29 },
];
export function vehicleIndex(spec:VehicleSpec){
  return VEHICLES.findIndex(base=>base.style===spec.style);
}
