import React from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildFaculty, disposeFaculty, setOpen } from './building.js';
import { BUILDING } from './stationsLayout.js';
import './model.css';

// The live 3D model of the Faculty of Business with its sorting stations. Lazy-loaded (three.js is heavy).
// Props: stations (placed: level, pos), selected id, open (floors apart, walls faded), onSelect(id), onReady().
const H = BUILDING.floorHeight;
const LIFT = 6.5; // how far each storey rises when the model opens
const BINS = [['paper', '#16a34a'], ['plastic', '#2563eb'], ['metal', '#ca8a04'], ['general', '#6b7280']];
const ease = (k) => 1 - (1 - k) ** 3;

function levelY(level, openK) { return level * (H + LIFT * ease(openK)) + 0.3; }

// The building: storeys rise and walls fade as the model opens (openRef goes from 0 to 1).
function Faculty({ openRef, model }) {
  useFrame(() => setOpen(model, ease(openRef.current), LIFT));
  return (
    <>
      <primitive object={model.site} />
      <primitive object={model.ground} />
      <primitive object={model.first} />
      <primitive object={model.roof} />
    </>
  );
}

// One sorting station: a row of four coloured bins, a pulsing ring on the floor and a pin above.
function Station({ station, selected, openRef, onSelect, anchor }) {
  const group = React.useRef(); const ring = React.useRef(); const pin = React.useRef();
  const materials = React.useMemo(() => BINS.map(([, c]) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })), []);
  React.useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const y = levelY(station.level, openRef.current);
    group.current.position.set(station.pos[0], y, station.pos[1]);
    const s = 1 + 0.25 * Math.sin(t * 2.4 + station.pos[0]);
    ring.current.scale.setScalar(selected ? 1.5 : s);
    pin.current.position.y = 2.6 + 0.25 * Math.sin(t * 2 + station.pos[1]);
    anchor.current.set(station.pos[0], y + 3.4, station.pos[1]);
  });
  const pick = (e) => { e.stopPropagation(); onSelect(station.id); };
  return (
    <group ref={group} onClick={pick} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
      {BINS.map(([id], i) => (
        <group key={id} position={[(i - 1.5) * 0.85, 0, 0]}>
          <mesh material={materials[i]} position={[0, 0.5, 0]} castShadow><boxGeometry args={[0.72, 1.0, 0.72]} /></mesh>
          <mesh material={materials[i]} position={[0, 1.04, 0]}><boxGeometry args={[0.8, 0.08, 0.8]} /></mesh>
        </group>
      ))}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[2.0, 2.35, 40]} />
        <meshBasicMaterial color={selected ? '#facc15' : '#a3e635'} transparent opacity={0.75} />
      </mesh>
      <group ref={pin}>
        <mesh position={[0, 0, 0]}><sphereGeometry args={[0.42, 20, 14]} /><meshStandardMaterial color={selected ? '#facc15' : '#22c55e'} emissive={selected ? '#a16207' : '#14532d'} /></mesh>
        <mesh position={[0, -0.55, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.3, 0.7, 16]} /><meshStandardMaterial color={selected ? '#facc15' : '#22c55e'} /></mesh>
      </group>
    </group>
  );
}

// Orbit controls: turns slowly by itself, the user can drag and zoom; flies to the selected station.
function Controls({ selectedStation, openRef, interactedRef, shift }) {
  const { camera, gl, size } = useThree();
  const controlsRef = React.useRef(null);
  const goal = React.useRef(new THREE.Vector3(0, 5, 0));
  React.useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true; c.dampingFactor = 0.08;
    c.autoRotate = true; c.autoRotateSpeed = 0.55;
    c.minDistance = 14; c.maxDistance = 120;
    c.maxPolarAngle = Math.PI * 0.47; c.minPolarAngle = Math.PI * 0.12;
    c.enablePan = false;
    c.target.set(0, 5, 0);
    const onStart = () => { interactedRef.current = true; };
    c.addEventListener('start', onStart);
    controlsRef.current = c;
    return () => { c.removeEventListener('start', onStart); c.dispose(); controlsRef.current = null; };
  }, [camera, gl, interactedRef]);
  // Cards cover part of the screen (a side on wide screens, the bottom on phones): shift = [x, y] in px
// moves the picture's centre to the free part.
  const [sx, sy] = shift;
  React.useEffect(() => {
    if (sx || sy) camera.setViewOffset(size.width, size.height, sx, sy, size.width, size.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }, [camera, size, sx, sy]);
  useFrame((_, dt) => {
    const c = controlsRef.current;
    if (!c) return;
    if (selectedStation) {
      goal.current.set(selectedStation.pos[0], levelY(selectedStation.level, openRef.current) + 1, selectedStation.pos[1]);
      c.autoRotate = false;
    } else {
      goal.current.set(0, 4 + 5 * openRef.current, 0);
      c.autoRotate = true;
    }
    c.target.lerp(goal.current, Math.min(1, dt * 2.5));
    if (selectedStation) {
      const d = camera.position.distanceTo(c.target);
      if (d > 26.5) camera.position.lerp(c.target.clone().add(camera.position.clone().sub(c.target).setLength(26)), Math.min(1, dt * 1.5));
    }
    c.update();
  });
  return null;
}

// Moves the HTML labels over the stations every frame (labels are DOM buttons, readable at any zoom).
function Labels({ anchors, labelRefs }) {
  const { camera, size } = useThree();
  const v = React.useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    anchors.forEach((a, id) => {
      const el = labelRefs.current.get(id);
      if (!el) return;
      v.copy(a.current).project(camera);
      const hidden = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
      el.style.opacity = hidden ? '0' : '1';
    });
  });
  return null;
}

function OpenTracker({ open, openRef }) {
  useFrame((_, dt) => {
    const target = open ? 1 : 0;
    openRef.current += Math.sign(target - openRef.current) * Math.min(Math.abs(target - openRef.current), dt / 1.4);
  });
  return null;
}

export default function FacultyModel({ stations, selected, open, onSelect, onReady, onInteract, labels = true, lang = 'ar', shift = [0, 0] }) {
  const model = React.useMemo(() => buildFaculty(), []);
  React.useEffect(() => () => disposeFaculty(model), [model]);
  const openRef = React.useRef(open ? 1 : 0);
  const interactedRef = React.useRef(false);
  const labelRefs = React.useRef(new Map());
  const anchors = React.useMemo(() => new Map(stations.map((s) => [s.id, { current: new THREE.Vector3() }])), [stations]);
  const selectedStation = stations.find((s) => s.id === selected) ?? null;
  const phone = typeof window !== 'undefined' && window.innerWidth < 700;
  // Narrow, tall screens need the camera farther away to fit the 34 m wide building.
  const [start] = React.useState(() => {
    const aspect = typeof window === 'undefined' ? 1.6 : window.innerWidth / window.innerHeight;
    const far = aspect < 0.75 ? 1.45 : aspect < 1.1 ? 1.2 : 1;
    return (phone ? [30, 22, 52] : [26, 16, 40]).map((v) => v * far);
  });

  React.useEffect(() => {
    const t = setInterval(() => { if (interactedRef.current) { onInteract?.(); clearInterval(t); } }, 400);
    return () => clearInterval(t);
  }, [onInteract]);

  return (
    <div className="faculty-model" data-open={open ? 'true' : 'false'}>
      <Canvas
        shadows={!phone}
        dpr={[1, phone ? 1.6 : 2]}
        camera={{ position: start, fov: phone ? 50 : 42, near: 0.5, far: 400 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl, scene }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          scene.background = new THREE.Color('#cfe4f1');
          scene.fog = new THREE.Fog('#cfe4f1', 90, 220);
          onReady?.();
        }}
        onPointerMissed={() => onSelect(null)}
      >
        <hemisphereLight args={['#eaf4ff', '#b9a37f', 1.6]} />
        <directionalLight position={[30, 40, 35]} intensity={2.4} castShadow
          shadow-mapSize={[1024, 1024]} shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={40} shadow-camera-bottom={-40} />
        <OpenTracker open={open} openRef={openRef} />
        <Faculty openRef={openRef} model={model} />
        {stations.map((s) => (
          <Station key={s.id} station={s} selected={s.id === selected} openRef={openRef} onSelect={onSelect} anchor={anchors.get(s.id)} />
        ))}
        <Controls selectedStation={selectedStation} openRef={openRef} interactedRef={interactedRef} shift={shift} />
        {labels && <Labels anchors={anchors} labelRefs={labelRefs} />}
      </Canvas>
      {labels && (
        <div className="model-labels" aria-hidden="true">
          {stations.map((s) => (
            <button key={s.id} type="button" tabIndex={-1} lang={lang}
              className={`model-label${s.id === selected ? ' on' : ''}`}
              ref={(el) => { if (el) labelRefs.current.set(s.id, el); else labelRefs.current.delete(s.id); }}
              onClick={() => onSelect(s.id)}>
              ♻ {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
