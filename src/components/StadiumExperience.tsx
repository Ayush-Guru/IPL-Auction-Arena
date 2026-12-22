import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** Lightweight, custom WebGL stadium set: instanced crowd, pitch, floodlights, trophy and atmospheric particles. */
export function StadiumExperience({ transition = 'idle' }: { transition?: 'idle' | 'create' | 'join' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const transitionRef = useRef(transition);
  useEffect(() => { transitionRef.current = transition; }, [transition]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
    } catch { canvas.dataset.fallback = 'true'; return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const compactDevice = window.innerWidth < 650;
    renderer.shadowMap.enabled = !compactDevice;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x07111f, 0.024);
    // A tiny procedural studio cubemap gives the metallic trophy real image-based reflections without external downloads.
    const environmentFaces = Array.from({ length: 6 }, (_, face) => {
      const env = document.createElement('canvas'); env.width = 128; env.height = 128;
      const envCtx = env.getContext('2d');
      if (envCtx) {
        const gradient = envCtx.createLinearGradient(0, 0, 0, 128); gradient.addColorStop(0, '#53728e'); gradient.addColorStop(.42, '#182a40'); gradient.addColorStop(1, '#050a12'); envCtx.fillStyle = gradient; envCtx.fillRect(0, 0, 128, 128);
        envCtx.fillStyle = face % 2 ? '#ffe7a8' : '#cceaff'; envCtx.globalAlpha = .85; envCtx.fillRect(18 + face * 7, 19, 32, 4); envCtx.fillRect(74 - face * 4, 52, 5, 38);
        envCtx.fillStyle = '#eeb944'; envCtx.globalAlpha = .55; envCtx.beginPath(); envCtx.arc(64, 91, 14, 0, Math.PI * 2); envCtx.fill();
      }
      return env;
    });
    const environment = new THREE.CubeTexture(environmentFaces); environment.colorSpace = THREE.SRGBColorSpace; environment.needsUpdate = true; scene.environment = environment;
    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, .1, 160);
    camera.position.set(0, 4.4, 34);
    const hemi = new THREE.HemisphereLight(0x97c9ff, 0x11150c, 1.25); scene.add(hemi);
    const moon = new THREE.DirectionalLight(0x8ab8ff, 2.2); moon.position.set(-8, 15, 7); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.camera.left = -24; moon.shadow.camera.right = 24; moon.shadow.camera.top = 18; moon.shadow.camera.bottom = -18; moon.shadow.bias = -.00025; scene.add(moon);
    const goldKey = new THREE.PointLight(0xffc95a, 110, 26, 2); goldKey.position.set(-4, 6.1, 5); scene.add(goldKey);
    const coolRim = new THREE.PointLight(0x4cdcff, 85, 34, 2); coolRim.position.set(5, 7, -1); scene.add(coolRim);

    const stadium = new THREE.Group(); scene.add(stadium);
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x111b2a, metalness: .72, roughness: .34, emissive: 0x07101d, emissiveIntensity: .35, side: THREE.DoubleSide });
    const standMat = new THREE.MeshStandardMaterial({ color: 0x18283a, metalness: .28, roughness: .82, side: THREE.DoubleSide });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x25384c, metalness: .65, roughness: .38 });
    // Three stepped oval-like stadium bowls, open at the top to preserve the night sky.
    for (let row = 0; row < 3; row++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(13.4 + row * 1.15, .62, 8, 100), row === 2 ? railMat : standMat);
      ring.scale.set(1.48, .7, 1); ring.position.set(0, 1.2 + row * 1.35, -8 - row * .25); ring.rotation.x = Math.PI / 2; stadium.add(ring);
      const fascia = new THREE.Mesh(new THREE.CylinderGeometry(16 + row * 1.1, 14.2 + row * 1.1, .62, 96, 1, true), darkMetal);
      fascia.scale.set(1.34, 1, .82); fascia.position.set(0, .8 + row * 1.28, -8); stadium.add(fascia);
    }
    // Stadium roof canopy and illuminated rim.
    const roof = new THREE.Mesh(new THREE.TorusGeometry(18.2, .24, 8, 120), new THREE.MeshStandardMaterial({ color: 0x28384a, metalness: .82, roughness: .3, emissive: 0x143452, emissiveIntensity: .55 }));
    roof.scale.set(1.37, .72, 1); roof.rotation.x = Math.PI / 2; roof.position.set(0, 6.6, -8); stadium.add(roof);
    const led = new THREE.Mesh(new THREE.TorusGeometry(14.4, .09, 5, 120), new THREE.MeshBasicMaterial({ color: 0xffd478 }));
    led.scale.set(1.43, .7, 1); led.rotation.x = Math.PI / 2; led.position.set(0, 3.45, -8); stadium.add(led);

    // A warm/cool crowd made from 1,500 instanced seat lights.
    const crowdGeometry = new THREE.BoxGeometry(.065, .09, .045);
    const crowdMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const crowdCount = compactDevice ? 650 : 1650;
    const crowd = new THREE.InstancedMesh(crowdGeometry, crowdMaterial, crowdCount);
    const dummy = new THREE.Object3D(); const colors = [0xffc85b, 0x63d7ef, 0xeaf4ff, 0xd75a44, 0x8ca5ff];
    for (let i = 0; i < crowdCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const tier = Math.min(2, Math.floor(i / (crowdCount / 3)));
      const radius = 13.3 + tier * 1.18;
      dummy.position.set(Math.cos(angle) * radius * 1.48, 1.35 + tier * 1.32 + (Math.random() - .5) * .65, -8 + Math.sin(angle) * radius * .82);
      dummy.rotation.y = -angle; dummy.scale.setScalar(.65 + Math.random() * .8); dummy.updateMatrix(); crowd.setMatrixAt(i, dummy.matrix);
      crowd.setColorAt(i, new THREE.Color(colors[Math.floor(Math.random() * colors.length)]).multiplyScalar(.42 + Math.random() * .72));
    }
    stadium.add(crowd);

    // Oval field with detailed procedural grass, boundary and central pitch.
    const grassCanvas = document.createElement('canvas'); grassCanvas.width = 256; grassCanvas.height = 256;
    const ctx = grassCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#234d38'; ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 18) { ctx.fillStyle = y % 36 ? '#39704b' : '#2d6041'; ctx.fillRect(0, y, 256, 9); }
      for (let i = 0; i < 12000; i++) { const v = Math.random() * 30; ctx.fillStyle = `rgba(${v},${70 + v},${35 + v},.28)`; ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 2); }
    }
    const grass = new THREE.CanvasTexture(grassCanvas); grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(7, 4); grass.colorSpace = THREE.SRGBColorSpace;
    const field = new THREE.Mesh(new THREE.CircleGeometry(11.8, 96), new THREE.MeshStandardMaterial({ map: grass, roughness: .95, metalness: 0 }));
    field.rotation.x = -Math.PI / 2; field.receiveShadow = true; field.scale.set(1.45, .85, 1); field.position.set(0, -.05, -7); stadium.add(field);
    const boundary = new THREE.Mesh(new THREE.TorusGeometry(11.35, .12, 6, 100), new THREE.MeshBasicMaterial({ color: 0xe8d39c })); boundary.rotation.x = Math.PI / 2; boundary.scale.set(1.45, .85, 1); boundary.position.set(0, .02, -7); stadium.add(boundary);
    const pitch = new THREE.Mesh(new THREE.BoxGeometry(2.25, .08, 8.2), new THREE.MeshStandardMaterial({ color: 0x927653, roughness: .96 })); pitch.position.set(0, .03, -7); pitch.receiveShadow = true; stadium.add(pitch);
    for (const z of [-10.55, -3.45]) {
      const crease = new THREE.Mesh(new THREE.BoxGeometry(2.5, .025, .06), new THREE.MeshBasicMaterial({ color: 0xffedc4 })); crease.position.set(0, .09, z); stadium.add(crease);
      for (let x = -.2; x <= .2; x += .2) { const stump = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .72, 8), new THREE.MeshStandardMaterial({ color: 0xf2dfae, roughness: .45 })); stump.position.set(x, .43, z); stadium.add(stump); }
    }

    // Floodlight towers with bright panels and restrained volumetric-style beams.
    const towerPositions = [[-16, -3], [16, -3], [-12, -14], [12, -14]] as const;
    for (const [x, z] of towerPositions) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.09, .18, 9.2, 8), railMat); pole.position.set(x, 3.7, z); stadium.add(pole);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.8, .45, .4), new THREE.MeshBasicMaterial({ color: 0xfff0c9 })); bar.position.set(x, 8.35, z); stadium.add(bar);
      const light = new THREE.SpotLight(0xd6e9ff, 90, 36, Math.PI / 5, .6, 1.5); light.position.set(x, 8.1, z); light.target.position.set(x * .3, 0, -7); scene.add(light, light.target);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4.4, 19, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xaccbff, transparent: true, opacity: .035, side: THREE.DoubleSide, depthWrite: false })); beam.position.set(x * .72, -.8, z); beam.rotation.x = Math.PI; stadium.add(beam);
    }
    // Giant far-side screen with animated score glow.
    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(5.3, 2.2, .42), darkMetal); screenFrame.position.set(0, 5.55, -19); stadium.add(screenFrame);
    const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(4.95, 1.84), new THREE.MeshBasicMaterial({ color: 0x06253a })); screenFace.position.set(0, 5.55, -18.77); stadium.add(screenFace);
    const screenWords = new THREE.Mesh(new THREE.PlaneGeometry(4.35, .27), new THREE.MeshBasicMaterial({ color: 0xf2cc72 })); screenWords.position.set(0, 5.66, -18.74); stadium.add(screenWords);
    for (let i = -2; i <= 2; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.36, .34, .025), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x28b8df : 0xffd46a })); bar.position.set(i * .68, 5.12, -18.73); stadium.add(bar); }

    // Real 3D trophy: spun metal body, raised handles, stem, foot and orbiting rings.
    const trophy = new THREE.Group(); trophy.position.set(-4.7, 2.4, 2.7); trophy.scale.setScalar(1.45); scene.add(trophy);
    const gold = new THREE.MeshStandardMaterial({ color: 0xe3a927, metalness: .93, roughness: .19, emissive: 0x4a2600, emissiveIntensity: .24 });
    const brightGold = new THREE.MeshStandardMaterial({ color: 0xffd866, metalness: .88, roughness: .16, emissive: 0x6a3900, emissiveIntensity: .28 });
    const bodyProfile = [new THREE.Vector2(.1, 0), new THREE.Vector2(.68, .04), new THREE.Vector2(.75, .16), new THREE.Vector2(.44, .32), new THREE.Vector2(.33, .68), new THREE.Vector2(.53, 1.14), new THREE.Vector2(.78, 1.44), new THREE.Vector2(.82, 1.58), new THREE.Vector2(.7, 1.7), new THREE.Vector2(.1, 1.7)];
    const cup = new THREE.Mesh(new THREE.LatheGeometry(bodyProfile, 48), brightGold); cup.position.y = .42; trophy.add(cup);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(.65, .8, .24, 48), gold); foot.position.y = .42; trophy.add(foot);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.2, .3, .62, 32), gold); stem.position.y = .1; trophy.add(stem);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.75, .92, .26, 48), brightGold); base.position.y = -.29; trophy.add(base);
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(side * .68, 1.78, 0), new THREE.Vector3(side * 1.16, 1.86, 0), new THREE.Vector3(side * 1.34, 1.51, 0), new THREE.Vector3(side * 1.12, 1.12, 0), new THREE.Vector3(side * .72, 1.22, 0)]);
      trophy.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, .105, 10, false), brightGold));
    }
    const emblem = new THREE.Mesh(new THREE.SphereGeometry(.19, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffecab, metalness: .85, roughness: .14, emissive: 0xffa900, emissiveIntensity: .4 })); emblem.position.set(0, 1.52, .76); trophy.add(emblem);
    const aura = new THREE.Mesh(new THREE.TorusGeometry(1.45, .024, 8, 90), new THREE.MeshBasicMaterial({ color: 0xffd35d, transparent: true, opacity: .85 })); aura.rotation.x = Math.PI * .36; aura.position.y = .75; trophy.add(aura);
    const aura2 = new THREE.Mesh(new THREE.TorusGeometry(1.62, .014, 6, 90), new THREE.MeshBasicMaterial({ color: 0x6bdfff, transparent: true, opacity: .55 })); aura2.rotation.set(.8, .3, .35); trophy.add(aura2);
    const trophyLight = new THREE.PointLight(0xffc84b, 24, 8); trophyLight.position.set(0, 2, 1.8); trophy.add(trophyLight);

    // 900 real 3D gold dust and sparks; one BufferGeometry, GPU-friendly points.
    const particleCount = compactDevice ? 380 : 900; const positions = new Float32Array(particleCount * 3); const speeds = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) { positions[i * 3] = (Math.random() - .5) * 45; positions[i * 3 + 1] = Math.random() * 17 - 2; positions[i * 3 + 2] = Math.random() * 26 - 18; speeds[i] = .12 + Math.random() * .42; }
    const particleGeometry = new THREE.BufferGeometry(); particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMaterial = new THREE.PointsMaterial({ color: 0xffd16b, size: .055, transparent: true, opacity: .74, sizeAttenuation: true, depthWrite: false });
    const particles = new THREE.Points(particleGeometry, particleMaterial); scene.add(particles);
    // Three staggered 3D firework bursts above the far stands.
    const fireworkDirections: THREE.Vector3[][] = []; const fireworkGeometry: THREE.BufferGeometry[] = []; const fireworkMaterials: THREE.PointsMaterial[] = [];
    for (let burst = 0; burst < 3; burst++) {
      const dirs = Array.from({ length: 84 }, () => new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize());
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(84 * 3), 3));
      const mat = new THREE.PointsMaterial({ color: [0xffd268, 0x70dcff, 0xff914f][burst], size: .085, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
      const sparks = new THREE.Points(geo, mat); sparks.position.set((burst - 1) * 6.2, 7 + (burst % 2) * 1.4, -10); scene.add(sparks);
      fireworkDirections.push(dirs); fireworkGeometry.push(geo); fireworkMaterials.push(mat);
    }
    const confetti = new THREE.InstancedMesh(new THREE.BoxGeometry(.075, .13, .025), new THREE.MeshBasicMaterial({ color: 0xe9bd66, transparent: true, opacity: .78 }), compactDevice ? 90 : 180);
    const confettiData: { x:number;y:number;z:number;speed:number;phase:number }[] = [];
    for (let i = 0; i < (compactDevice ? 90 : 180); i++) { const data = { x:(Math.random()-.5)*34,y:Math.random()*18,z:(Math.random()-.5)*23-8,speed:.8+Math.random()*1.4,phase:Math.random()*Math.PI*2 }; confettiData.push(data); dummy.position.set(data.x,data.y,data.z); dummy.rotation.set(Math.random()*6,Math.random()*6,Math.random()*6); dummy.updateMatrix(); confetti.setMatrixAt(i,dummy.matrix); }
    scene.add(confetti);

    trophy.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = true; });
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), innerWidth < 650 ? .42 : .62, .58, .76);
    composer.addPass(bloom);
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 }; const raycaster = new THREE.Raycaster(); const mouse = new THREE.Vector2();
    let hovered = false;
    const onPointerMove = (event: PointerEvent) => {
      pointer.targetX = (event.clientX / innerWidth - .5) * 1.15; pointer.targetY = (event.clientY / innerHeight - .5) * .62;
      mouse.set(event.clientX / innerWidth * 2 - 1, -(event.clientY / innerHeight) * 2 + 1); raycaster.setFromCamera(mouse, camera);
      const hit = raycaster.intersectObject(cup, false).length > 0;
      if (hit !== hovered) { hovered = hit; trophy.scale.setScalar(hit ? 1.58 : 1.45); (aura.material as THREE.MeshBasicMaterial).opacity = hit ? 1 : .85; (aura2.material as THREE.MeshBasicMaterial).opacity = hit ? .9 : .55; if (reducedMotion) composer.render(); }
    };
    const onResize = () => { const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.fov = w < 650 ? 58 : 45; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, w < 650 ? 1.15 : 1.5)); composer.setPixelRatio(Math.min(devicePixelRatio || 1, w < 650 ? 1.15 : 1.5)); composer.setSize(w, h); bloom.strength = w < 650 ? .38 : .62; };
    window.addEventListener('pointermove', onPointerMove, { passive: true }); window.addEventListener('resize', onResize);
    const clock = new THREE.Clock(); let raf = 0;
    const render = () => {
      if (!reducedMotion) raf = requestAnimationFrame(render); const t = clock.getElapsedTime();
      pointer.x += (pointer.targetX - pointer.x) * .025; pointer.y += (pointer.targetY - pointer.y) * .025;
      camera.position.x += (pointer.x * .48 - camera.position.x) * .018;
      camera.position.y += (4.35 - pointer.y * .36 - camera.position.y) * .018;
      const transitionMode = transitionRef.current;
      const desiredZ = transitionMode === 'create' ? 12.2 : transitionMode === 'join' ? 15.8 : 22 - (hovered ? 1.2 : 0);
      camera.position.z += (desiredZ - camera.position.z) * .025;
      camera.lookAt(pointer.x * .12, 2.3 + pointer.y * .09, -4);
      if (!reducedMotion) {
        trophy.rotation.y = Math.sin(t * .18) * .16 + Math.sin(t * .09) * .06;
        trophy.position.y = 2.4 + Math.sin(t * .7) * .12;
        aura.rotation.z = t * .22; aura2.rotation.y = -t * .16;
        goldKey.intensity = 100 + Math.sin(t * 1.4) * 14;
        for (let i = 0; i < particleCount; i++) { positions[i * 3 + 1] += speeds[i] * .012; if (positions[i * 3 + 1] > 14) positions[i * 3 + 1] = -2; }
        particleGeometry.attributes.position.needsUpdate = true;
        for (let i = 0; i < confettiData.length; i++) { const d = confettiData[i]; dummy.position.set(d.x + Math.sin(t * .35 + d.phase) * .5, (d.y - t * d.speed * .14) % 17, d.z); dummy.rotation.set(t * .7 + d.phase, t * .48, t * .62 + d.phase); dummy.updateMatrix(); confetti.setMatrixAt(i, dummy.matrix); }
        confetti.instanceMatrix.needsUpdate = true;
        for (let burst = 0; burst < fireworkGeometry.length; burst++) {
          const age = (t + burst * 2.15) % 6.45; const radius = age < 1.45 ? age * 1.65 : 0; const attr = fireworkGeometry[burst].attributes.position as THREE.BufferAttribute;
          fireworkMaterials[burst].opacity = age < 1.45 ? Math.max(0, 1 - age / 1.55) : 0;
          for (let i = 0; i < fireworkDirections[burst].length; i++) { const d = fireworkDirections[burst][i]; attr.setXYZ(i, d.x * radius, d.y * radius - age * age * .22, d.z * radius); }
          attr.needsUpdate = true;
        }
        stadium.rotation.y = Math.sin(t * .04) * .018;
      }
      composer.render();
    };
    render();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', onPointerMove); window.removeEventListener('resize', onResize); scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.InstancedMesh) { o.geometry.dispose(); const m = o.material; (Array.isArray(m) ? m : [m]).forEach((mat) => mat.dispose()); } }); grass.dispose(); environment.dispose(); composer.dispose(); renderer.dispose(); };
  }, []);
  return <canvas ref={canvasRef} className="stadium-webgl" aria-hidden="true" data-transition={transition} />;
}
