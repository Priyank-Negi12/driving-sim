
import { VEHICLE_SCALE } from '../vehicles/specs';
import * as THREE from 'three';
import type { Style } from '../vehicles/specs';

// Chase camera: eases toward a point behind and above the car.
// Drag to orbit, scroll to zoom, double-click to reset, V for first person.

// Eye position for each vehicle, from the middle of the body (metres).
// left (+) / right (-), up, forward (+) / back (-). Cars are right-hand drive.
export const EYES: Record<Style, THREE.Vector3> = {
  truck:new THREE.Vector3(-.65,1.52,3.03),
  bus:new THREE.Vector3(-.68,1.39,4.28),
  pickup: new THREE.Vector3(-0.4,0.68, 0.31),
  coupe: new THREE.Vector3(-0.4, 0.412, -0.24),
  offroad: new THREE.Vector3(-0.4, 0.72, -0.12),
  adventure: new THREE.Vector3(0, 1.115, -0.18),
  naked: new THREE.Vector3(0, 1.01, -0.16),
  cruiser: new THREE.Vector3(0,0.96, -0.18),
};

export function eyePoint(out:THREE.Vector3,style:Style,passenger:boolean){
  out.copy(EYES[style]);
  if(passenger){
    if(out.x)out.x*=-1;
    else {out.z-=.52;out.y+=.17}
  }
  return out;
}

export function createFollowCamera(
  camera: THREE.PerspectiveCamera,
  target: THREE.Object3D,
  domElement: HTMLElement,
  style: () => Style, // which vehicle you're in right now
  cockpit: HTMLInputElement, fov:HTMLInputElement,
) {
  const wanted = new THREE.Vector3();
  const look = new THREE.Vector3();
  const follow = camera.position.clone(); // smoothed chase position, before your input
  const offset = new THREE.Vector3();
  const orbit = new THREE.Spherical();

  let yaw = 0;
  let pitch = 0;
  let zoom = 1;
  let dragging = false,px=0,py=0;
  let firstPerson = false;
  const view = new THREE.Euler(0, 0, 0, 'YXZ');
  const last = target.position.clone(); // where the car was last frame

  domElement.style.touchAction = 'none'; // stop touch drags scrolling the page

  domElement.addEventListener('pointerdown', (e) => {
    if(dragging)return;
    px=e.clientX;py=e.clientY;
    domElement.setPointerCapture(e.pointerId);
    dragging = true;
  });

  domElement.addEventListener('lostpointercapture', () => {
    dragging = false;
  });

  domElement.addEventListener('pointermove', (e) => {
    if (!domElement.hasPointerCapture(e.pointerId)) return;
    const dx=e.clientX-px,dy=e.clientY-py;
    px=e.clientX;py=e.clientY;
    yaw -= dx * 0.005;
    if(firstPerson)yaw=THREE.MathUtils.clamp(yaw,-1.35,1.35);
    pitch = THREE.MathUtils.clamp(
      pitch - dy * 0.005,
      firstPerson ? -0.6 : -1.1,
      firstPerson ? 0.6 : 0.2,
    );
  });

  domElement.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom = THREE.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.5, 2.5);
    },
    { passive: false },
  );

  domElement.addEventListener('dblclick', () => {
    yaw = 0;
    pitch = 0;
    zoom = 1;
  });

  const head=new THREE.Quaternion();
  const tilt=new THREE.Quaternion();
  const level=new THREE.Quaternion();
  const up=new THREE.Vector3(0,1,0);
  return function update(dt: number, frame:THREE.Group, bike:boolean,passenger=false): THREE.Euler | undefined {
    if(firstPerson!==cockpit.checked){
      firstPerson=cockpit.checked;
      yaw=pitch=0;

      head.copy(target.quaternion);
    }
    const degrees=firstPerson?Number(fov.value):60;
    if(camera.fov!==degrees){camera.fov=degrees;camera.updateProjectionMatrix()}
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(target.quaternion);
    f.y = 0; // ignore pitch and roll so the view stays level
    f.normalize();

    // Swing back behind the car while it drives forward (unless you're dragging)
    const forward = offset.subVectors(target.position, last).dot(f); // metres this frame
    last.copy(target.position);
    if (!dragging && (firstPerson || forward > 1 * dt)) { // faster than 1 m/s
      const ease = Math.exp(-3 * dt); // lower number = slower return
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)) * ease; // take the short way round
      pitch *= ease;
    }
    const heavy=style()==='truck'||style()==='bus';
    wanted.copy(target.position).addScaledVector(f,heavy?-15:-9);
    wanted.y += heavy?5.9:3.5;
    if(follow.distanceToSquared(wanted)>45**2)follow.copy(wanted);
    follow.lerp(wanted, 1 - Math.exp(-5 * dt)); // same feel at any frame rate
    look.copy(target.position);
    look.y += heavy?1.7:1;

    if (firstPerson) {
      // Sit inside the car and tilt with it; dragging looks around
      eyePoint(camera.position,style(),passenger).multiplyScalar(VEHICLE_SCALE)
        .applyQuaternion(frame.quaternion).add(frame.position)
        .applyQuaternion(target.quaternion).add(target.position);
      level.setFromAxisAngle(up,Math.atan2(f.x,f.z));
      level.slerp(target.quaternion,bike?.95:.86);
      // Keep a little horizon stabilization while leaning with the rider.
      level.multiply(tilt.identity().slerp(frame.quaternion,bike?.82:.7));
      head.slerp(level,head.angleTo(level)>.6?1:1-Math.exp(-29*dt));
      view.set(pitch-(bike?.205:.105), yaw + Math.PI, 0); // a camera faces -z, the car faces +z
      camera.quaternion.setFromEuler(view).premultiply(head);
      return view;
    }

    // Apply your orbit and zoom on top of the chase position
    orbit.setFromVector3(offset.subVectors(follow, look));
    orbit.theta += yaw;
    orbit.phi = THREE.MathUtils.clamp(orbit.phi + pitch, 0.15, 1.5);
    orbit.radius *= heavy?Math.max(.7,zoom):zoom;
    camera.position.setFromSpherical(orbit).add(look);
    camera.lookAt(look);
    return undefined;
  };
}