import { VEHICLE_SCALE as S } from './specs';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

import type { Controls } from '../input/keyboard';
import { FIXED_STEP } from '../physics/world';

import type { VehicleSpec } from './specs';
import { createModel, createWheel } from './carModel';
import { loadCustomModel } from './customModel';
import { HANDLING, type Handling } from './handling';

// ============================================================
// VEHICLE CONSTANTS
// ============================================================

const WHEEL_COUNT = 4;
const WHEEL_REST_LENGTH = 0.35 * S;

const BIKE_MAX_LEAN = 0.64;
const LEAN_RATE = 7;        // how quickly a bike tips into a bend
const UPRIGHT_RATE = 8;     // how strongly the hidden physics body is kept level

// ============================================================
// CAR CLASS
// ============================================================

export class Car {
  private frame = new THREE.Group();

  rocket=false;
  moon=false;
  private hopDelay=0;
  powerFactor=1;
  traction=1;
  gust=0;
  impactCount=0;
  crashAt=-Infinity;
  peakDrop=0;
  private fallStart=-Infinity;
  private impactSpeed=0;
  private recordCrash(){
    if(this.impactSpeed>=70&&this.impactSpeed<=100)this.crashAt=performance.now();
  }
  damage=0;
  private airBrake=0;
  speed = 0;
  offRoad = false;        // set by main.ts
  readonly handling: Handling;
  private lean = 0;
  private prevLean = 0;

  private body: RAPIER.RigidBody;
  private controller: RAPIER.DynamicRayCastVehicleController;

  private wheels: THREE.Group[] = [];

  private prevPos = new THREE.Vector3();
  private prevRot = new THREE.Quaternion();

  private rockedAt=-1000;
  private cooldown=0;
  private flying=0;
  private beforeStep=0;
  private freeFall=0;
  private airTime=0;
  private landed=0;
  private lastAir=0;
  private shake=0;
  private burst=0;
  get stunt(){return {shake:this.shake,burst:this.burst,air:this.airTime,landed:this.landed>0?this.lastAir:0};}
  private launch(lift:number,turn:number){
    if(this.spec.heavy||lift<2||this.cooldown>0||this.flying>0)return;
    this.cooldown=1.1;this.flying=.001;this.landed=0;this.airTime=0;
    this.shake=.32;this.burst++;
    const v=this.body.linvel(),w=this.body.angvel(),q=this.mesh.quaternion;
    const spin=new THREE.Vector3(-lift*.19,turn*.42,(turn<0?-1:1)*lift*.29).applyQuaternion(q);
    this.body.setLinvel({x:v.x,y:Math.max(v.y,lift),z:v.z},true);
    this.body.setAngvel({x:w.x+spin.x,y:w.y+spin.y,z:w.z+spin.z},true);
    this.body.setAngularDamping(.32);
  }
  afterStep(){
    const v=this.body.linvel(),speed=Math.hypot(v.x,v.z);
    const height=this.body.translation().y;
    if(v.y<-2){
      this.fallStart=Math.max(height,this.fallStart);
      this.peakDrop=Math.max(this.peakDrop,this.fallStart-height);
    }else this.fallStart=-Infinity;
    if(this.beforeStep-speed>7)this.recordCrash();
    this.cooldown=Math.max(0,this.cooldown-FIXED_STEP);
    this.shake=Math.max(0,this.shake-FIXED_STEP);
    this.landed=Math.max(0,this.landed-FIXED_STEP);
    if(!this.flying){
      const lost=this.beforeStep-speed;
      if(this.beforeStep>23&&lost>10)this.launch(Math.min(11,2+lost*.39),this.steer*3);
      return;
    }
    this.flying+=FIXED_STEP;
    const grounded=[0,1,2,3].some(i=>this.controller.wheelIsInContact(i));
    if(!grounded)this.airTime+=FIXED_STEP;
    const landed=this.flying>.16&&(grounded||this.freeFall<-1.6&&v.y>this.freeFall+1.5);
    this.freeFall=v.y;
    if(landed||this.flying>4){
      this.lastAir=this.airTime;this.airTime=0;this.flying=0;this.cooldown=.85;
      this.body.setAngularDamping(this.spec.bike?.8:2);
      if(landed){this.landed=2;this.shake=.2;}
    }
  }
  private roll=0;
  private pitch=0;
  private wobble=0;
  receiveImpact(hit:number[],at:number[]){
    const p=this.body.translation(),v=this.body.linvel();
    if(Math.hypot(p.x-at[0],p.y-at[1],p.z-at[2])>4)return;
    const strength=Math.hypot(hit[0],hit[1]);
    if(!this.spec.heavy&&hit[6])this.damage=Math.min(1,this.damage+hit[6]);
    if(strength>1)this.impactCount++;
    if(strength>5)this.recordCrash();
    if(strength>1){
      const q=this.mesh.quaternion;
      const yaw=Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y));
      this.roll=THREE.MathUtils.clamp((hit[0]*Math.cos(yaw)-hit[1]*Math.sin(yaw))*.013,-.14,.14);
      this.pitch=THREE.MathUtils.clamp((hit[1]*Math.cos(yaw)+hit[0]*Math.sin(yaw))*.009,-.1,.1);
      this.rockedAt=performance.now();
    }
    this.body.setTranslation({x:p.x+hit[2],y:p.y,z:p.z+hit[3]},true);
    this.body.setLinvel({x:v.x+hit[0],y:v.y+Math.min(.52,strength*.033),z:v.z+hit[1]},true);
    if(hit[4]){
      const w=this.body.angvel();
      this.body.setAngvel({x:w.x,y:THREE.MathUtils.clamp(w.y+hit[4],-2.8,2.8),z:w.z},true);
    }
    this.launch(hit[5]??0,hit[4]??0);
    this.prevPos.x+=hit[2];this.prevPos.z+=hit[3];
  }
  get motion(){
    const v=this.body.linvel();
    return [v.x,v.z,this.body.angvel().y] as const;
  }
  get wheelSteer(){return this.steer;}
  get visualFrame(){return this.frame}
  get vehicleLean(){return this.lean+this.wobble;}
  get steeringAngle(){return this.steer}
  private steer = 0;
  private bars = 0;
  private reverseHold = 0;

  // Smooth engine response.
  private throttleOutput = 0;

  private modelLoadId = 0;
  private disposed = false;

  constructor(
    private world: RAPIER.World,
    readonly spec: VehicleSpec,
    readonly mesh = new THREE.Group(),
  ) {
    this.handling = HANDLING[spec.style];
    const x=spec.halfSize.x*S, y=spec.halfSize.y*S, z=spec.halfSize.z*S;
    const mass = spec.mass;

    // --------------------------------------------------------
    // 1. PHYSICS BODY
    // --------------------------------------------------------

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setCanSleep(false).setCcdEnabled(true)

        // Damping reduces unwanted rotation.
        .setAngularDamping(spec.bike ? 0.8 : 2.0)

        .setAdditionalMassProperties(
          mass,
          {
            x: 0,

            // Lower centre of mass for better stability.
            y: (spec.heavy ? .12 : spec.bike ? -0.55 : -0.65)*S,

            z: 0,
          },
          {
            x: (mass / 3) * ((spec.heavy?1.1:y*y) + z * z),
            y: (mass / 3) * (x * x + z * z),

            // More resistance to rolling over.
            z:
              (mass / 3) *
              (x * x + (spec.heavy?1.1:y*y) + 0.6*S*S) *
              (spec.bike ? 1.2 : 1.8),
          },
          {
            x: 0,
            y: 0,
            z: 0,
            w: 1,
          },
        ),
    );

    const extra=spec.heavy?.91*S:0;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(x, y+extra, z).setTranslation(0,extra,0).setDensity(0),
      this.body,
    );

    // --------------------------------------------------------
    // 2. VEHICLE CONTROLLER
    // --------------------------------------------------------

    this.controller = world.createVehicleController(this.body);

    // Forward direction is +Z.
    this.controller.setIndexForwardAxis = 2;

    this.createPhysicsWheels();

    // --------------------------------------------------------
    // 3. VISUAL MODEL
    // --------------------------------------------------------

    this.buildMesh();
  }

  // ==========================================================
  // PHYSICS WHEELS
  // ==========================================================

  private createPhysicsWheels(): void {
    const { x } = this.spec.halfSize;

    const wheelPositions = [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];

    wheelPositions.forEach(([side, end], index) => {
      const position = {
        x: side * x * S,
        y: -0.15*S,
        z: (end * S * this.spec.wheelbase) / 2,
      };

      this.controller.addWheel(
        position,
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        WHEEL_REST_LENGTH,
        this.spec.wheelRadius * S,
      );

      // Vehicle-specific suspension damping.
      const isOffroad =
        this.spec.style === 'offroad' ||
        this.spec.style === 'pickup';

      const compression = this.spec.bike
        ? 3.8
        : isOffroad
          ? 3.2
          : 4.6;

      const relaxation = this.spec.bike
        ? 4.3
        : isOffroad
          ? 3.8
          : 5.2;

      if(this.spec.heavy)this.controller.setWheelMaxSuspensionForce(index,this.spec.mass*9.81*.95);
      this.controller.setWheelSuspensionStiffness(
        index,
        this.spec.stiffness/S,
      );

      this.controller.setWheelSuspensionCompression(
        index,
        compression,
      );

      this.controller.setWheelSuspensionRelaxation(
        index,
        relaxation,
      );

      this.controller.setWheelFrictionSlip(
        index,
        this.spec.grip,
      );
    });
  }

  // ==========================================================
  // VISUAL MODEL
  // ==========================================================

  private buildMesh(): void {
    const { bike, wheelRadius, style, halfSize } = this.spec;

    const currentLoadId = ++this.modelLoadId;

    this.mesh.clear();
    this.frame.scale.setScalar(S);
    this.frame.clear();
    this.wheels.length = 0;

    this.frame.add(createModel(this.spec));

    // Bikes display two visual wheels.
    // Cars display all four.
    const visibleWheelIndices = bike
      ? [0, 2]
      : [0, 1, 2, 3];

    for (const index of visibleWheelIndices) {
      const wheel = new THREE.Group();

      wheel.userData.index = index;
      wheel.rotation.order = 'YXZ';

      wheel.add(createWheel(wheelRadius, bike));

      this.wheels.push(wheel);
      this.frame.add(wheel);
    }

    // Optional realistic GLB model.
    loadCustomModel(style, halfSize.z * 2)
      .then((model) => {
        if (!model || this.disposed) return;
        if (currentLoadId !== this.modelLoadId) return;

        this.frame.children.forEach((child) => {
          child.visible = false;
        });

        this.frame.add(model);

        model.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.layers.set(1);
        object.castShadow = true;
            object.receiveShadow = true;
          }
        });
      })
      .catch((error) => {
        console.warn(
          `Could not load custom model for ${style}:`,
          error,
        );
      });

    this.mesh.add(this.frame);

    this.mesh.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.layers.set(1);
        object.castShadow = true;
      }
    });
  }

  // ==========================================================
  // CLEANUP
  // ==========================================================

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.modelLoadId++;

    this.world.removeVehicleController(this.controller);
    this.world.removeRigidBody(this.body);

    this.mesh.remove(this.frame);
    this.frame.clear();
    this.wheels.length = 0;
  }

  // ==========================================================
  // VEHICLE PHYSICS
  // Call once before each world.step().
  // ==========================================================

  update(input: Controls): void {
    if (this.disposed) return;

    // --------------------------------------------------------
    // 1. SAVE PREVIOUS TRANSFORM
    // --------------------------------------------------------

    const position = this.body.translation();
    const rotation = this.body.rotation();

    this.prevPos.set(position.x, position.y, position.z);

    this.prevRot.set(
      rotation.x,
      rotation.y,
      rotation.z,
      rotation.w,
    );

    // --------------------------------------------------------
    // 2. FORWARD SPEED
    // --------------------------------------------------------

    const velocity = this.body.linvel();
    this.beforeStep=Math.hypot(velocity.x,velocity.z);
    this.impactSpeed=this.beforeStep*3.6;
    if(this.gust&&this.beforeStep>2)this.body.applyImpulse({x:this.spec.mass*this.gust*FIXED_STEP,y:0,z:0},true);

    const forward = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(this.prevRot);

    this.speed = forward.dot(
      new THREE.Vector3(
        velocity.x,
        velocity.y,
        velocity.z,
      ),
    );

    const absSpeed = Math.abs(this.speed);

    // --------------------------------------------------------
    // 3. INPUT
    // --------------------------------------------------------

    const throttle = THREE.MathUtils.clamp(
      input.throttle,
      -1,
      1,
    );

    // Fixed-step impulses keep the ride independent of frame rate.
    this.hopDelay=Math.max(0,this.hopDelay-FIXED_STEP);
    if((this.moon||this.rocket)&&!this.flying&&this.prevRot.w**2+this.prevRot.y**2>.8){
      const grounded=this.controller.wheelIsInContact(0)||this.controller.wheelIsInContact(1);
      const mass=this.spec.mass;
      if(this.moon&&grounded&&absSpeed>5&&!this.hopDelay){
        this.body.applyImpulse({x:0,y:mass*5.6,z:0},true);
        this.hopDelay=2.5;
      }else if(this.moon&&!grounded&&velocity.y<0){
        this.body.applyImpulse({x:0,y:mass*5*FIXED_STEP,z:0},true);
      }
      if(this.rocket&&grounded&&throttle>.8&&!input.handbrake&&this.speed>=0&&absSpeed<55){
        const push=mass*19*FIXED_STEP;
        this.body.applyImpulse({x:forward.x*push,y:0,z:forward.z*push},true);
      }
    }
    const steeringInput = THREE.MathUtils.clamp(
      input.steer,
      -1,
      1,
    );

    // Smooth accelerator response.
    const throttleRate =
      Math.abs(throttle) > Math.abs(this.throttleOutput)
        ? (this.spec.heavy?1.6:4.5)
        : 8.0;

    const throttleBlend =
      1 - Math.exp(-throttleRate * FIXED_STEP);

    this.throttleOutput +=
      (throttle - this.throttleOutput) * throttleBlend;

    // --------------------------------------------------------
    // 4. ENGINE AND BRAKES
    // --------------------------------------------------------

    // Impulse per wheel per step that gives this vehicle's braking in m/s².
    const brakeImpulse = (this.spec.mass * this.handling.brake) / 120;
    // 1 on the road, lower off it.
    const surface = this.offRoad ? this.handling.offRoad : 1;
    const maxSpeed = this.spec.maxSpeed * surface * surface * Math.sqrt(this.powerFactor);

    let engine = 0;
    let brake = 0;

    if (throttle > 0) {
      if (this.speed < -0.5) {
        // Brake before changing from reverse to forward.
        brake = brakeImpulse;
      } else {
        engine =
          this.spec.engineForce * this.throttleOutput;
      }
    } else if (throttle < 0) {
      if (this.speed > 0.5) {
        // Brake before changing from forward to reverse.
        brake = brakeImpulse;
      } else if (this.speed > -8) {
        engine =
          this.spec.engineForce *
          this.throttleOutput *
          0.55;
      }
    } else {
      // Release throttle: engine braking and rolling resistance.
      if (absSpeed < 0.5) {
        brake = brakeImpulse * 0.2;
      } else {
        brake = this.spec.mass / 220;
      }
    }

    // Reduce engine power as maximum speed approaches.
    const speedRatio = THREE.MathUtils.clamp(
      absSpeed / maxSpeed,
      0,
      1,
    );

    const torqueMultiplier =
      1 - this.handling.fade * Math.pow(speedRatio, 1.5);

    engine *= torqueMultiplier * this.handling.power * surface;
    // forward.y is the slope: positive when the nose points uphill.
    engine *= 1 + this.handling.climb * Math.max(0, forward.y * Math.sign(engine)) * 4;

    if(this.spec.bike){
      // The controller applies engine force to each of two rear contact rays.
      // Limit total wheel thrust at launch. Space brakes both axles on bikes.
      const acceleration=this.spec.style==='naked'?6.8:this.spec.style==='adventure'?5.25:4.8;
      const limit=this.spec.mass*acceleration*.5;
      engine=THREE.MathUtils.clamp(engine,-limit*.45,limit);
      if(throttle<0 && absSpeed<.55) this.reverseHold+=FIXED_STEP;
      else if(throttle>=0 || this.speed>.55) this.reverseHold=0;
      if(input.handbrake || (throttle<0 && this.speed>=-.5 && this.reverseHold<.42)){
        engine=0;
        brake=brakeImpulse;
      }
      if(throttle===0 && !input.handbrake && absSpeed>.5) brake=this.spec.mass/101;
    }

    // Speed limits.
    engine*=this.powerFactor*(1-.55*this.damage);
    if(this.spec.heavy){
      // Power-limited diesel above crawling speed, pneumatic brake lag.
      const watts=this.spec.style==='truck'?165000:180000;
      engine=Math.sign(engine)*Math.min(Math.abs(engine),watts/(2*Math.max(1,absSpeed)));
      if(this.speed<=-4&&engine<0)engine=0;
      this.airBrake+=(brake-this.airBrake)*(1-Math.exp(-FIXED_STEP*(brake>this.airBrake?5:9)));
      brake=this.airBrake;
    }
    if (this.speed >= maxSpeed && engine > 0) {
      engine = 0;
    }

    if (this.speed <= -8 && engine < 0) {
      engine = 0;
    }

    // --------------------------------------------------------
    // 5. SPEED-SENSITIVE STEERING
    // --------------------------------------------------------

    // Bikes: never ask for a tighter turn than the tyres can hold at this speed.
    // Cars: the steering angle shrinks as speed rises.
    const steeringLimit = this.spec.bike || this.spec.heavy
      ? Math.min(
          this.spec.maxSteer,
          Math.atan((this.spec.wheelbase * S * this.handling.corner * surface) / Math.max(1, absSpeed * absSpeed)),
        )
      : Math.min(this.spec.maxSteer, 0.42) * (1 - 0.62 * Math.pow(speedRatio, 1.35));

    const targetSteering =
      steeringInput * steeringLimit;

    const steeringBlend =
      1 - Math.exp(-this.handling.response * FIXED_STEP);

    this.steer +=
      (targetSteering - this.steer) * steeringBlend;

    // --------------------------------------------------------
    // Bikes steer by desired turn rate. Ramp the rider input before applying
    // the speed limit, so acceleration cannot leave excess steering lock.
    if(this.spec.bike){
      const rate=steeringInput===0 || this.bars*steeringInput<0 ? 12 : this.handling.response*.54;
      this.bars+=(steeringInput-this.bars)*(1-Math.exp(-rate*FIXED_STEP));
      const command=this.bars*(.55+.45*Math.abs(this.bars));
      const yawCap=this.spec.style==='cruiser'?.72:this.spec.style==='naked'?.95:.84;
      const turnRate=Math.min(yawCap,(this.handling.corner+2.5)*surface/Math.max(1,absSpeed));
      this.steer=command*Math.min(.34,Math.atan(this.spec.wheelbase*S*turnRate/Math.max(1,absSpeed)));
    }

    // 6. ACKERMANN STEERING
    // --------------------------------------------------------

    let leftSteering = this.steer;
    let rightSteering = this.steer;

    if (!this.spec.bike && Math.abs(this.steer) > 0.001) {
      const wheelbase = this.spec.wheelbase;
      const trackWidth = this.spec.halfSize.x * 2;

      const turnRadius =
        wheelbase / Math.tan(Math.abs(this.steer));

      const innerRadius = Math.max(
        0.2,
        turnRadius - trackWidth / 2,
      );

      const outerRadius =
        turnRadius + trackWidth / 2;

      const innerAngle = Math.atan(
        wheelbase / innerRadius,
      );

      const outerAngle = Math.atan(
        wheelbase / outerRadius,
      );

      if (this.steer > 0) {
        leftSteering = innerAngle;
        rightSteering = outerAngle;
      } else {
        leftSteering = -outerAngle;
        rightSteering = -innerAngle;
      }
    }

    // --------------------------------------------------------
    // 7. APPLY PHYSICS TO EACH WHEEL
    // --------------------------------------------------------

    for (let i = 0; i < WHEEL_COUNT; i++) {
      const isRearWheel = i >= 2;
      const isLeftWheel = i === 0 || i === 2;

      // Front wheel steering.
      let wheelSteering = 0;

      if (!isRearWheel) {
        wheelSteering = isLeftWheel
          ? leftSteering
          : rightSteering;
      }

      this.controller.setWheelSteering(
        i,
        wheelSteering,
      );

      // Rear-wheel drive by default.
      // AWD vehicles power all wheels.
      const isDrivenWheel =
        isRearWheel || this.spec.allWheelDrive;

      this.controller.setWheelEngineForce(
        i,
        isDrivenWheel ? engine : 0,
      );

      // Normal braking has a front bias.
      const normalBrake =
        brake * (isRearWheel ? 0.38 : 0.62);

      // Handbrake acts on rear wheels.
      const wheelBrake =
        !this.spec.bike && isRearWheel && input.handbrake
          ? brakeImpulse * 1.35
          : normalBrake;

      this.controller.setWheelBrake(i, wheelBrake);

      // Reduce car grip slightly to make cornering less abrupt.
      // Bikes retain their original grip.
      const gripMultiplier = this.spec.bike
        ? 1.0
        : 0.86 - 0.08 * speedRatio;

      const speedGrip =
        this.spec.grip * gripMultiplier * surface;

      // Reduce rear grip during handbrake use.
      const wheelGrip =
        !this.spec.bike && isRearWheel && input.handbrake
          ? speedGrip * 0.58
          : speedGrip;

      this.controller.setWheelFrictionSlip(
        i,
        wheelGrip*this.traction,
      );
    }

    // --------------------------------------------------------
    // 8. UPDATE VEHICLE CONTROLLER
    // --------------------------------------------------------

    this.controller.updateVehicle(FIXED_STEP);

    if (this.spec.bike&&!this.flying) this.balance();
  }

  // A bike is simulated as a narrow four-wheeler. Keep that body level, and
  // lean only the visible model to match the turn.
  private balance(): void {
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.prevRot);
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(this.prevRot);
    const spin = this.body.angvel();
    const angular = new THREE.Vector3(spin.x, spin.y, spin.z);
    angular.addScaledVector(ahead, -side.y * UPRIGHT_RATE - angular.dot(ahead)); // replace roll rate
    const contacts=this.controller.wheelIsInContact(0)||this.controller.wheelIsInContact(1)||
      this.controller.wheelIsInContact(2)||this.controller.wheelIsInContact(3);
    // Damp pitching on broken pavement without forcing the wheels to follow the ground in flight.
    if(contacts){
      const pitchRate=angular.dot(side);
      angular.addScaledVector(side,THREE.MathUtils.clamp(pitchRate*.91,-1.6,1.6)-pitchRate);
      angular.y=THREE.MathUtils.clamp(angular.y,-1.1,1.1);
    }
    this.body.setAngvel(angular, true);

    const target = THREE.MathUtils.clamp(
      -Math.atan((this.speed * angular.y) / 9.81), -BIKE_MAX_LEAN, BIKE_MAX_LEAN,
    );
    this.prevLean = this.lean;
    this.lean += (target - this.lean) * (1 - Math.exp(-LEAN_RATE * FIXED_STEP));
  }

  // ==========================================================
  // RESET / SPAWN VEHICLE
  // ==========================================================

  placeAt({
    x,
    y,
    z,
    yaw,
  }: {
    x: number;
    y: number;
    z: number;
    yaw: number;
  }): void {
    if (this.disposed) return;

    const rotation = new THREE.Quaternion()
      .setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        yaw,
      );

    const spawnY = y + 1.2*S;

    this.body.setTranslation(
      { x, y: spawnY, z },
      true,
    );

    this.body.setRotation(rotation, true);

    this.body.setLinvel(
      { x: 0, y: 0, z: 0 },
      true,
    );

    this.body.setAngvel(
      { x: 0, y: 0, z: 0 },
      true,
    );

    this.prevPos.set(x, spawnY, z);
    this.prevRot.copy(rotation);

    this.crashAt=-Infinity;this.fallStart=-Infinity;this.peakDrop=0;this.impactSpeed=0;
    this.damage=this.airBrake=0;
    this.speed = 0;
    this.steer = this.bars = this.reverseHold = 0;
    this.throttleOutput = 0;
    this.lean = this.prevLean = 0;this.rockedAt=-1000;this.wobble=0;
    this.flying=this.airTime=this.shake=this.freeFall=this.landed=0;
    this.cooldown=.45;
    this.body.setAngularDamping(this.spec.bike?.8:2);

    this.frame.rotation.set(0, 0, 0);
    this.frame.position.set(0, 0, 0);
  }

  // ==========================================================
  // RENDER SYNCHRONISATION
  // Call after world.step().
  // ==========================================================

  keepAboveRoad(road:number[][],index:number){
    const p=this.body.translation();
    for(const k of [index-1,index]){
      const a=road[k],b=road[k+1];
      if(!a||!b)continue;
      const dx=b[0]-a[0],dz=b[2]-a[2];
      const t=Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.z-a[2])*dz)/(dx*dx+dz*dz)));
      if(Math.hypot(p.x-a[0]-dx*t,p.z-a[2]-dz*t)>3.55)continue;
      const deck=a[1]+(b[1]-a[1])*t;
      if(p.y>=deck+.12||p.y<deck-1.6)continue;
      const v=this.body.linvel();
      this.body.setTranslation({...p,x:p.x,y:deck+.45,z:p.z},true);
      this.body.setLinvel({x:v.x,y:Math.max(0,v.y),z:v.z},true);
      break;
    }
  }

  park(){
    this.body.setLinvel({x:0,y:0,z:0},true);
    this.body.setAngvel({x:0,y:0,z:0},true);
    this.speed=0;
    this.prevPos.copy(this.body.translation());
    const q=this.body.rotation();
    this.prevRot.set(q.x,q.y,q.z,q.w);
  }
  sync(alpha: number): void {
    if (this.disposed) return;

    const interpolation = THREE.MathUtils.clamp(
      alpha,
      0,
      1,
    );

    const position = this.body.translation();
    const rotation = this.body.rotation();

    const currentPosition = new THREE.Vector3(
      position.x,
      position.y,
      position.z,
    );

    const currentRotation = new THREE.Quaternion(
      rotation.x,
      rotation.y,
      rotation.z,
      rotation.w,
    );

    this.mesh.position
      .copy(this.prevPos)
      .lerp(currentPosition, interpolation);

    this.mesh.quaternion
      .copy(this.prevRot)
      .slerp(currentRotation, interpolation);

    // --------------------------------------------------------
    const age=(performance.now()-this.rockedAt)*.001;
    const wave=age<1?Math.sin(age*19)*Math.exp(-age*4.6):0;
    this.wobble=this.roll*wave;
    this.frame.children[0].scale.set(1+.05*this.damage,1-.44*this.damage,1-.22*this.damage);
    this.frame.rotation.x=this.pitch*wave;
    this.frame.rotation.z=this.wobble;
    // MOTORCYCLE LEAN
    // --------------------------------------------------------

    if (this.spec.bike) {
      // Lean about the tyres' contact with the ground, not the body's centre.
      const ground = -0.15*S - (this.controller.wheelSuspensionLength(0) ?? WHEEL_REST_LENGTH) - this.spec.wheelRadius*S;
      const lean = THREE.MathUtils.lerp(this.prevLean, this.lean, interpolation);
      this.frame.rotation.z = lean+this.wobble;
      this.frame.position.set(ground * Math.sin(lean), ground * (1 - Math.cos(lean)), 0);
    }

    // --------------------------------------------------------
    // WHEEL VISUALS
    // --------------------------------------------------------

    for (const wheel of this.wheels) {
      const index = wheel.userData.index as number;

      const connection =
        this.controller.wheelChassisConnectionPointCs(index);

      if (!connection) continue;

      const suspensionLength =
        this.controller.wheelSuspensionLength(index) ??
        WHEEL_REST_LENGTH;

      const wheelX = this.spec.bike
        ? 0
        : connection.x * 0.91;

      wheel.position.set(
        wheelX/S,
        (connection.y - suspensionLength)/S,
        connection.z/S,
      );

      const wheelRotation =
        this.controller.wheelRotation(index) ?? 0;

      const wheelSteering =
        this.controller.wheelSteering(index) ?? 0;

      wheel.rotation.set(
        -wheelRotation,
        wheelSteering,
        0,
      );
    }
  }
}