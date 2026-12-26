import React from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { applyCut, buildFaculty, disposeFaculty, stationKit } from './building.js';
import { BUILDING, ROOMS } from './stationsLayout.js';
import './model.css';

// The live 3D model of the Faculty of Business with its sorting stations. Lazy-loaded (three.js is heavy).
// Props: stations (placed: level, pos), selected id, view ('out' | 0 | 1: outside, ground floor, first floor),
// onSelect(id), onInteract() (the visitor dragged the model), shift [x, y] px (cards cover part of the screen).
const H = BUILDING.floorHeight;
const CUT = { out: 60, 0: 1.9, 1: H + 1.9 }; // height of the dollhouse cut per view
const SKY = ['#9cc9ea', '#e9f2f7'];
const stationY = (level) => (level < 0 ? 0 : level * H + 0.32);
const viewOfLevel = (level) => (level < 0 ? 'out' : level);

// Camera position and target for each view; phones and tall screens stand farther away.
function shotFor(view, far) {
  if (view === 'out') return { p: [24 * far, 13 * far, 46 * far], t: [0, 3.5, 6] };
  const y = view * H;
  return { p: [6 * far, y + 30 * far, 30 * far], t: [0, y, 0] };
}

function skyTexture() {
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, SKY[0]); g.addColorStop(1, SKY[1]); x.fillStyle = g; x.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The building, cut open at the height of the current view (one plane shared by all its materials).
function Faculty({ model, plane, view }) {
  useFrame((_, dt) => applyCut(model, plane, CUT[view], dt));
  return (
    <>
      <primitive object={model.site} />
      <primitive object={model.ground} />
      <primitive object={model.first} />
      <primitive object={model.roof} />
    </>
  );
}

// One sorting station: four labelled bins with lids, a sign on a post, a pulsing ring and a pin above.
function Station({ station, selected, onSelect, anchor }) {
  const kit = React.useMemo(() => stationKit(), []);
  const ring = React.useRef(); const pin = React.useRef();
  const y = stationY(station.level);
  React.useEffect(() => { anchor.current.set(station.pos[0], y + 3.6, station.pos[1]); }, [anchor, station, y]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    ring.current.scale.setScalar(selected ? 1.4 : 1 + 0.2 * Math.sin(t * 2.4 + station.pos[0]));
    pin.current.position.y = 3.0 + 0.22 * Math.sin(t * 2 + station.pos[1]);
  });
  const pick = (e) => { e.stopPropagation(); onSelect(station.id); };
  const color = selected ? '#facc15' : '#22c55e';
  return (
    <group position={[station.pos[0], y, station.pos[1]]} rotation={[0, station.pos[1] < -BUILDING.depth / 2 ? Math.PI / 2 : 0, 0]} onClick={pick}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
      {kit.bins.map((b, i) => (
        <group key={b.id} position={[(i - 1.5) * 0.8, 0, 0]}>
          <mesh geometry={kit.body} material={b.body} position={[0, 0.5, 0]} castShadow receiveShadow />
          <mesh geometry={kit.lid} material={b.lid} position={[0, 1.04, 0]} castShadow />
          <mesh geometry={kit.label} material={b.label} position={[0, 0.62, 0.315]} />
        </group>
      ))}
      <mesh material={kit.post} position={[-1.9, 0.9, 0]} castShadow><cylinderGeometry args={[0.04, 0.04, 1.8, 8]} /></mesh>
      <mesh geometry={kit.boardGeo} material={kit.board} position={[-1.9, 1.95, 0]} />
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[2.1, 2.4, 40]} />
        <meshBasicMaterial color={selected ? '#facc15' : '#84cc16'} transparent opacity={0.8} />
      </mesh>
      <group ref={pin}>
        <mesh><sphereGeometry args={[0.38, 20, 14]} /><meshStandardMaterial color={color} emissive={selected ? '#a16207' : '#14532d'} /></mesh>
        <mesh position={[0, -0.5, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.28, 0.65, 16]} /><meshStandardMaterial color={color} /></mesh>
      </group>
    </group>
  );
}

// Orbit controls: turn slowly, drag and zoom; fly to each view's shot and to the selected station.
function Controls({ view, selectedStation, interactedRef, shift, far }) {
  const { camera, gl, size } = useThree();
  const controlsRef = React.useRef(null);
  const flight = React.useRef(null);
  React.useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true; c.dampingFactor = 0.08;
    c.autoRotate = true; c.autoRotateSpeed = 0.45;
    c.minDistance = 10; c.maxDistance = 130;
    c.maxPolarAngle = Math.PI * 0.46; c.minPolarAngle = Math.PI * 0.08;
    c.enablePan = false;
    const s = shotFor('out', far); c.target.set(...s.t);
    const onStart = () => { interactedRef.current = true; flight.current = null; };
    c.addEventListener('start', onStart);
    controlsRef.current = c;
    return () => { c.removeEventListener('start', onStart); c.dispose(); controlsRef.current = null; };
  }, [camera, gl, interactedRef, far]);

  // A new view or a new station starts a short flight of the camera.
  React.useEffect(() => {
    if (selectedStation) {
      const [x, z] = selectedStation.pos; const y = stationY(selectedStation.level);
      const out = selectedStation.level < 0;
      const behind = out && z < -BUILDING.depth / 2; // back-yard stations are seen from behind the building
      // The yard behind is only 14 m deep (the next building stands at z = -22): look along it from the east.
      const cam = behind ? [x + 13, y + 7, z - 1] : [x + (out ? -4 : 7), y + (out ? 7 : 11), z + (out ? 12 : 11)];
      flight.current = { p: new THREE.Vector3(...cam), t: new THREE.Vector3(x, y + 1, z) };
    } else {
      const s = shotFor(view, far);
      flight.current = { p: new THREE.Vector3(...s.p), t: new THREE.Vector3(...s.t) };
    }
  }, [view, selectedStation, far]);

  const [sx, sy] = shift;
  React.useEffect(() => {
    if (sx || sy) camera.setViewOffset(size.width, size.height, sx, sy, size.width, size.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }, [camera, size, sx, sy]);

  useFrame((_, dt) => {
    const c = controlsRef.current;
    if (!c) return;
    c.autoRotate = !selectedStation;
    const f = flight.current;
    if (f) {
      const k = Math.min(1, dt * 2.2);
      camera.position.lerp(f.p, k); c.target.lerp(f.t, k);
      if (camera.position.distanceTo(f.p) < 0.3 && c.target.distanceTo(f.t) < 0.1) flight.current = null;
    }
    c.update();
  });
  return null;
}

// Moves the HTML labels (stations and rooms) over their spots every frame.
// A label is hidden while the building stands between the camera and its spot (front or back yard).
const EDGE = BUILDING.depth / 2;
function behindBuilding(spot, cam) {
  if (Math.abs(spot.x) > BUILDING.width / 2 + 1) return false;
  return (spot.z < -EDGE && cam.z > -EDGE + 1) || (spot.z > EDGE - 2.5 && cam.z < -EDGE);
}

function Labels({ anchors, labelRefs }) {
  const { camera, size } = useThree();
  const v = React.useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    anchors.forEach((a, id) => {
      const el = labelRefs.current.get(id);
      if (!el) return;
      v.copy(a).project(camera);
      const hidden = v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05 || (a.y < 6 && behindBuilding(a, camera.position));
      el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
      el.style.visibility = hidden ? 'hidden' : 'visible';
    });
  });
  return null;
}

// calm: the agent page's background (only the focused station is labelled, no rooms); badge: { key, text, tone }
// shown over the selected station for a moment (+10 after a logged item, a notice after a report).
export default function FacultyModel({ stations, selected, view = 'out', onSelect, onInteract, lang = 'ar', shift = [0, 0], calm = false, badge = null }) {
  const plane = React.useMemo(() => new THREE.Plane(new THREE.Vector3(0, -1, 0), CUT.out), []);
  const model = React.useMemo(() => buildFaculty([plane]), [plane]);
  React.useEffect(() => () => disposeFaculty(model), [model]);
  const sky = React.useMemo(() => skyTexture(), []);
  const interactedRef = React.useRef(false);
  const labelRefs = React.useRef(new Map());
  const phone = typeof window !== 'undefined' && window.innerWidth < 700;
  const [far] = React.useState(() => {
    const aspect = typeof window === 'undefined' ? 1.6 : window.innerWidth / window.innerHeight;
    return aspect < 0.75 ? 1.55 : aspect < 1.1 ? 1.25 : 1;
  });

  // Bins are drawn for the outdoor stations and the current floor; labels only for the current view.
  const shown = React.useMemo(() => stations.filter((s) => (calm ? s.id === selected : viewOfLevel(s.level) === view || s.id === selected)), [stations, view, selected, calm]);
  const rooms = React.useMemo(() => (view === 'out' || calm ? [] : ROOMS[view]), [view, calm]);
  const stationAnchors = React.useMemo(() => new Map(stations.map((s) => [s.id, { current: new THREE.Vector3() }])), [stations]);
  const anchors = React.useMemo(() => {
    const map = new Map();
    shown.forEach((s) => map.set(`s:${s.id}`, stationAnchors.get(s.id).current));
    if (selected && stationAnchors.get(selected)) map.set('badge', stationAnchors.get(selected).current);
    rooms.forEach((r) => {
      const [x0, z0, x1, z1] = r.at;
      map.set(`r:${r.id}`, new THREE.Vector3((x0 + x1) / 2, view * H + 1.0, (z0 + z1) / 2));
    });
    return map;
  }, [shown, rooms, stationAnchors, view, selected]);
  const selectedStation = stations.find((s) => s.id === selected) ?? null;

  React.useEffect(() => {
    const t = setInterval(() => { if (interactedRef.current) { onInteract?.(); clearInterval(t); } }, 400);
    return () => clearInterval(t);
  }, [onInteract]);

  const label = (id) => (el) => { if (el) labelRefs.current.set(id, el); else labelRefs.current.delete(id); };

  return (
    <div className="faculty-model" data-view={String(view)}>
      <Canvas
        shadows={!phone}
        dpr={[1, phone ? 1.6 : 2]}
        camera={{ position: shotFor('out', far).p, fov: phone ? 50 : 40, near: 0.5, far: 500 }}
        gl={{ antialias: true, powerPreference: 'high-performance', localClippingEnabled: true }}
        onCreated={({ gl, scene }) => {
          gl.localClippingEnabled = true;
          gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
          scene.background = sky;
          scene.fog = new THREE.Fog(SKY[1], 110, 260);
        }}
        onPointerMissed={() => onSelect(null)}
      >
        <hemisphereLight args={['#eef6ff', '#b8a483', 1.5]} />
        <directionalLight position={[35, 45, 40]} intensity={2.6} castShadow
          shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03}
          shadow-camera-left={-45} shadow-camera-right={45} shadow-camera-top={45} shadow-camera-bottom={-45} />
        <Faculty model={model} plane={plane} view={view} />
        {stations.filter((s) => s.level < 0 || viewOfLevel(s.level) === view || s.id === selected).map((s) => (
          <Station key={s.id} station={s} selected={s.id === selected} onSelect={onSelect} anchor={stationAnchors.get(s.id)} />
        ))}
        <Controls view={view} selectedStation={selectedStation} interactedRef={interactedRef} shift={shift} far={far} />
        <Labels anchors={anchors} labelRefs={labelRefs} />
      </Canvas>
      <div className="model-labels" aria-hidden="true">
        {rooms.map((r) => (
          <span key={`r:${r.id}`} className="model-room" ref={label(`r:${r.id}`)} lang={lang}>{r.name[lang === 'en' ? 'en' : 'ar']}</span>
        ))}
        {badge && selected && (
          <span key={badge.key} className={`model-badge ${badge.tone ?? ''}`} ref={label('badge')} lang={lang} dir={/^[+\d]/.test(badge.text) ? 'ltr' : undefined}>{badge.text}</span>
        )}
        {shown.map((s) => (
          <button key={`s:${s.id}`} type="button" tabIndex={-1} lang={lang}
            className={`model-label${s.id === selected ? ' on' : ''}`} ref={label(`s:${s.id}`)} onClick={() => onSelect(s.id)}>
            ♻ {s.name}
          </button>
        ))}
      </div>
    </div>
  );
}
