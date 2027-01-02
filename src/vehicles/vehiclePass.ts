import * as THREE from 'three';

// The road and terrain can render at a reduced pixel count. Preserve scene depth
// when upscaling so the vehicle still disappears behind walls and rocks.
export function vehiclePass(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.Camera) {
  const target=new THREE.WebGLRenderTarget(1,1,{
    depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType),
    type:THREE.HalfFloatType
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms:{world:{value:target.texture},depth:{value:target.depthTexture}},
    depthFunc:THREE.AlwaysDepth,
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D world,depth;
      varying vec2 vUv;
      void main(){
        gl_FragDepth=texture2D(depth,vUv).x;
        gl_FragColor=texture2D(world,vUv);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  const screen=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  quad.frustumCulled=false;
  for(const light of scene.children){
    if(light instanceof THREE.Light) light.layers.enable(1);
    if(light instanceof THREE.DirectionalLight) light.shadow.camera.layers.enable(1);
  }
  renderer.info.autoReset=false;
  return (ratio:number)=>{
    renderer.info.reset();
    const size=renderer.getSize(resolution);
    const width=Math.max(1,Math.round(size.x*ratio)),height=Math.max(1,Math.round(size.y*ratio));
    if(ratio>=renderer.getPixelRatio()*.94 || !renderer.extensions.has('EXT_color_buffer_float')){
      camera.layers.enable(1);
      renderer.render(scene,camera);
      return;
    }
    target.setSize(width,height);
    camera.layers.set(0);
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    renderer.render(quad,screen);
    renderer.autoClear=false;
    camera.layers.set(1);
    renderer.render(scene,camera);
    renderer.autoClear=true;
    camera.layers.set(0);
  };
}
const resolution=new THREE.Vector2();
