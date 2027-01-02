import RAPIER from '@dimforge/rapier3d-compat';

export const FIXED_STEP = 1 / 60; // physics always advances by the same amount

export async function createPhysics(): Promise<RAPIER.World> {
  await RAPIER.init(); // loads the WebAssembly engine
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_STEP;
  return world;
}
