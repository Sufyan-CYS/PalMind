/**
 * PalMind city in real 3D (WebGL / three.js via React Three Fiber).
 *
 * Same layout (SLOTS) and props as the SVG <CityScene>, so pages can switch between them.
 * Lit windows glow through a bloom pass, glowing paths carry light pulses from the hub,
 * students walk, buses drive the ring road, turbines turn, and a smooth camera flies to any
 * building. Performance: instanced trees/people, shared textures, capped pixel ratio, and an
 * automatic quality drop (no bloom, lower resolution) when the frame rate falls.
 */
import { Html, PerformanceMonitor, Sparkles, Stars } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import logoMarkDark from '../../assets/logo-mark-dark.png';
import { SLOTS, type BuildingKind, type Slot } from './CityScene';
import { rng } from './iso';

const CENTER = 11; // grid centre of the city
const UNIT_H = 26; // SVG height units per 3D unit
const HUB: [number, number] = [11, 11];
const ROAD_A = 4.5;
const ROAD_B = 18.5;

const C = {
  bg: '#0b2029',
  ground: '#143542',
  road: '#0a1c24',
  wall: '#3a5a6c',
  wallDark: '#26414f',
  roof: '#4b6f82',
  teal: '#2a9690',
  glow: new THREE.Color('#47d6cc').multiplyScalar(2.2),
  orange: '#e8ae45',
  orangeGlow: new THREE.Color('#ffb84d').multiplyScalar(2.4),
  indigo: '#5866a8',
  cream: '#f3f0e6',
};

const toWorld = (i: number, j: number): [number, number] => [i - CENTER, j - CENTER];
const slotCenter = (s: Slot): [number, number] => toWorld(s.i + s.w / 2, s.j + s.d / 2);
const slotHeight = (s: Slot) => s.h / UNIT_H;

function route(s: Slot): THREE.Vector3[] {
  const [bx, bz] = slotCenter(s);
  const [hx, hz] = toWorld(...HUB);
  return [new THREE.Vector3(hx, 0.03, hz), new THREE.Vector3(bx, 0.03, hz), new THREE.Vector3(bx, 0.03, bz)];
}

// ---------------------------------------------------------------- shared textures
function windowTextures(seed: number) {
  const W = 256;
  const H = 512;
  const cols = 8;
  const rows = 16;
  const color = document.createElement('canvas');
  const emit = document.createElement('canvas');
  color.width = emit.width = W;
  color.height = emit.height = H;
  const cx = color.getContext('2d')!;
  const ex = emit.getContext('2d')!;
  const r = rng(seed);
  const grad = cx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#46677a');
  grad.addColorStop(1, '#2c4757');
  cx.fillStyle = grad;
  cx.fillRect(0, 0, W, H);
  ex.fillStyle = '#000';
  ex.fillRect(0, 0, W, H);
  const cw = W / cols;
  const ch = H / rows;
  for (let y = 0; y < rows; y++) {
    // floor slab line
    cx.fillStyle = 'rgba(255,255,255,0.05)';
    cx.fillRect(0, y * ch, W, 2);
    for (let x = 0; x < cols; x++) {
      const lit = r() < 0.58;
      const px = x * cw + cw * 0.2;
      const py = y * ch + ch * 0.24;
      const ww = cw * 0.6;
      const wh = ch * 0.5;
      cx.fillStyle = lit ? '#f6c46a' : '#132733';
      cx.fillRect(px, py, ww, wh);
      if (lit) {
        const warm = r();
        ex.fillStyle = warm > 0.8 ? '#fff1c9' : warm > 0.3 ? '#ffc35c' : '#ff9f40';
        ex.fillRect(px, py, ww, wh);
      }
    }
  }
  const mk = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: mk(color), emissiveMap: mk(emit) };
}

function useWindowSets() {
  return useMemo(() => [11, 23, 37, 51].map(windowTextures), []);
}

// ---------------------------------------------------------------- camera rig
function CameraRig({ focus, zoom, rest }: { focus?: string | null; zoom: number; rest?: { y: number; scale: number } }) {
  const { camera, size } = useThree();
  const target = useRef(new THREE.Vector3());
  const desired = useMemo(() => new THREE.Vector3(), []);
  const lookAt = useMemo(() => new THREE.Vector3(), []);
  const dir = useMemo(() => new THREE.Vector3(1, 1.08, 1).normalize(), []);

  useFrame((state, delta) => {
    const slot = SLOTS.find((s) => s.id === focus);
    const aspect = size.width / Math.max(size.height, 1);
    // distance that keeps the whole city in view (phones in portrait need more)
    const fitDist = aspect < 1 ? 58 / aspect ** 0.55 : aspect < 1.4 ? 56 : 50;
    let dist = fitDist / (rest?.scale ?? 1);
    if (slot) {
      const [x, z] = slotCenter(slot);
      lookAt.set(x, slotHeight(slot) * 0.55, z);
      dist = (40 / Math.max(zoom, 0.5)) * 1.15;
    } else {
      // looking at a point above the ground moves the city lower on screen (room for hero text)
      lookAt.set(0, 1 + (rest?.y ?? 0) / 16, 0);
    }
    // gentle idle orbit when nothing is focused
    const t = state.clock.elapsedTime;
    const orbit = slot ? 0 : Math.sin(t * 0.05) * 0.18;
    const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), orbit);
    desired.copy(lookAt).addScaledVector(d, dist);
    const k = 1 - Math.exp(-delta * 1.8);
    camera.position.lerp(desired, k);
    target.current.lerp(lookAt, k);
    camera.lookAt(target.current);
  });
  return null;
}

// ---------------------------------------------------------------- city pieces
function Ground() {
  const grid = useMemo(() => {
    const g = new THREE.GridHelper(36, 18, '#1f5b63', '#14394a');
    (g.material as THREE.Material).transparent = true;
    (g.material as THREE.Material).opacity = 0.35;
    return g;
  }, []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow position={[0, 0, 0]}>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={C.ground} roughness={0.95} />
      </mesh>
      <primitive object={grid} position={[0, 0.005, 0]} />
      {/* ring road */}
      {[
        [ROAD_A, ROAD_A, ROAD_B, ROAD_A],
        [ROAD_A, ROAD_B, ROAD_B, ROAD_B],
        [ROAD_A, ROAD_A, ROAD_A, ROAD_B],
        [ROAD_B, ROAD_A, ROAD_B, ROAD_B],
      ].map(([i1, j1, i2, j2], k) => {
        const [x1, z1] = toWorld(i1, j1);
        const [x2, z2] = toWorld(i2, j2);
        const horizontal = z1 === z2;
        const len = horizontal ? Math.abs(x2 - x1) + 1.2 : Math.abs(z2 - z1) + 1.2;
        return (
          <group key={k} position={[(x1 + x2) / 2, 0.012, (z1 + z2) / 2]} rotation-y={horizontal ? 0 : Math.PI / 2}>
            <mesh rotation-x={-Math.PI / 2} receiveShadow>
              <planeGeometry args={[len, 1.1]} />
              <meshStandardMaterial color={C.road} roughness={0.8} />
            </mesh>
            {Array.from({ length: Math.floor(len / 1.2) }).map((_, n) => (
              <mesh key={n} rotation-x={-Math.PI / 2} position={[-len / 2 + 0.6 + n * 1.2, 0.004, 0]}>
                <planeGeometry args={[0.5, 0.06]} />
                <meshBasicMaterial color={C.orange} transparent opacity={0.55} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

function GlowPaths() {
  const routes = useMemo(() => SLOTS.filter((s) => s.kind !== 'hub').map(route), []);
  const pulses = useRef<THREE.Mesh[]>([]);
  const curves = useMemo(
    () =>
      routes.map((pts) => {
        const c = new THREE.CurvePath<THREE.Vector3>();
        c.add(new THREE.LineCurve3(pts[0], pts[1]));
        c.add(new THREE.LineCurve3(pts[1], pts[2]));
        return c;
      }),
    [routes],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    pulses.current.forEach((m, k) => {
      if (!m) return;
      const p = ((t / (3 + (k % 5) * 0.7)) + k * 0.13) % 1;
      m.position.copy(curves[k].getPointAt(p));
      m.position.y = 0.08;
    });
  });
  return (
    <group>
      {curves.map((c, k) => (
        <mesh key={k}>
          <tubeGeometry args={[c as unknown as THREE.Curve<THREE.Vector3>, 48, 0.045, 6, false]} />
          <meshBasicMaterial color={C.glow} toneMapped={false} />
        </mesh>
      ))}
      {curves.map((c, k) => {
        const end = c.getPointAt(1);
        return (
          <mesh key={`n${k}`} position={[end.x, 0.02, end.z]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.35, 0.45, 32]} />
            <meshBasicMaterial color={C.glow} toneMapped={false} transparent opacity={0.8} />
          </mesh>
        );
      })}
      {curves.map((_, k) => (
        <mesh key={`p${k}`} ref={(m) => (pulses.current[k] = m!)}>
          <sphereGeometry args={[0.11, 12, 12]} />
          <meshBasicMaterial color={new THREE.Color('#eafffd').multiplyScalar(3)} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const PALETTE: Partial<Record<BuildingKind, { roof: string; trim: string }>> = {
  library: { roof: C.indigo, trim: '#3a477f' },
  lab: { roof: '#2f7f7a', trim: '#1a4a49' },
  arcade: { roof: '#5b4a7e', trim: '#332a49' },
  passport: { roof: '#9b7a3a', trim: '#58441f' },
};

interface BuildingProps {
  slot: Slot;
  order: number;
  label: string;
  highlighted: boolean;
  dim: boolean;
  interactive: boolean;
  showLabel: boolean;
  youLabel: string;
  windows: { map: THREE.Texture; emissiveMap: THREE.Texture }[];
  onSelect?: (s: Slot) => void;
}

const Building3D = memo(function Building3D({ slot: s, order, label, highlighted, dim, interactive, showLabel, youLabel, windows, onSelect }: BuildingProps) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const [x, z] = slotCenter(s);
  const H = slotHeight(s);
  const born = useRef<number | null>(null);
  const isTall = s.kind === 'grade' || s.kind === 'game';
  const pal = PALETTE[s.kind];

  // per-building window material (cloned textures so each repeat matches the building size)
  const mats = useMemo(() => {
    const set = windows[order % windows.length];
    const map = set.map.clone();
    const em = set.emissiveMap.clone();
    map.needsUpdate = em.needsUpdate = true;
    const rx = Math.max(1, Math.round(s.w * 2.2)) / 8;
    const ry = Math.max(1, Math.round(H * 2.4)) / 16;
    map.repeat.set(rx, ry);
    em.repeat.set(rx, ry);
    const wall = new THREE.MeshStandardMaterial({
      map,
      emissiveMap: em,
      emissive: new THREE.Color('#ffb347'),
      emissiveIntensity: 1.6,
      roughness: 0.75,
      metalness: 0.05,
      color: pal ? new THREE.Color(pal.trim).lerp(new THREE.Color('#ffffff'), 0.55) : undefined,
    });
    const roof = new THREE.MeshStandardMaterial({ color: pal?.roof ?? (highlighted ? '#3f8f8a' : C.roof), roughness: 0.6 });
    return { wall, roof, all: [wall, wall, roof, roof, wall, wall] };
  }, [windows, order, s.w, H, pal, highlighted]);

  useFrame(({ clock }) => {
    if (!group.current || !body.current) return;
    if (born.current === null) born.current = clock.elapsedTime + 0.15 + order * 0.07;
    const t = Math.min(1, Math.max(0, (clock.elapsedTime - born.current) / 1.1));
    const ease = 1 - Math.pow(1 - t, 3) + Math.sin(t * Math.PI) * 0.08; // rise with a small overshoot
    body.current.scale.y = Math.max(0.001, ease);
    const lift = hover && interactive ? 0.25 : 0;
    group.current.position.y += (lift - group.current.position.y) * 0.15;
    mats.wall.emissiveIntensity = (hover ? 2.4 : dim ? 1.0 : 1.6) + Math.sin(clock.elapsedTime * 2 + order) * 0.08;
  });

  useEffect(() => () => {
    mats.wall.map?.dispose();
    mats.wall.emissiveMap?.dispose();
    mats.wall.dispose();
    mats.roof.dispose();
  }, [mats]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    onSelect?.(s);
  };

  return (
    <group
      ref={group}
      position={[x, 0, z]}
      onClick={onClick}
      onPointerOver={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      <group ref={body}>
        {s.kind === 'hub' ? (
          <Hub3D w={s.w} d={s.d} h={H} mats={mats} />
        ) : s.kind === 'mentor' ? (
          <MentorTower3D h={H} />
        ) : (
          <>
            <mesh castShadow receiveShadow position={[0, H / 2, 0]} material={mats.all}>
              <boxGeometry args={[s.w * 0.92, H, s.d * 0.92]} />
            </mesh>
            {/* parapet + roof details */}
            <mesh position={[0, H + 0.06, 0]} castShadow>
              <boxGeometry args={[s.w * 0.96, 0.12, s.d * 0.96]} />
              <meshStandardMaterial color={highlighted ? '#47d6cc' : '#5a7f92'} emissive={highlighted ? '#47d6cc' : '#000'} emissiveIntensity={highlighted ? 1.2 : 0} />
            </mesh>
            {isTall && (
              <>
                <mesh position={[-s.w * 0.2, H + 0.32, -s.d * 0.15]} castShadow>
                  <boxGeometry args={[0.5, 0.4, 0.4]} />
                  <meshStandardMaterial color="#6b8ea0" roughness={0.5} />
                </mesh>
                <mesh position={[s.w * 0.22, H + 0.5, s.d * 0.2]}>
                  <cylinderGeometry args={[0.02, 0.02, 0.8]} />
                  <meshStandardMaterial color="#9fb0b6" />
                </mesh>
                <BlinkLight position={[s.w * 0.22, H + 0.92, s.d * 0.2]} color="#ff4d4d" phase={order} />
              </>
            )}
            {s.kind === 'lab' && (
              <>
                <mesh position={[-0.3, H + 0.1, 0]}>
                  <sphereGeometry args={[0.55, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
                  <meshStandardMaterial color="#47d6cc" emissive="#2a9690" emissiveIntensity={1.4} transparent opacity={0.85} />
                </mesh>
                <mesh position={[0.55, H + 0.1, 0.3]}>
                  <sphereGeometry args={[0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                  <meshStandardMaterial color="#47d6cc" emissive="#2a9690" emissiveIntensity={1.2} />
                </mesh>
              </>
            )}
            {s.kind === 'library' && (
              <group position={[0, H + 0.55, 0]}>
                <mesh rotation={[0, 0, 0.35]} position={[-0.35, 0, 0]}>
                  <boxGeometry args={[0.8, 0.04, 1.1]} />
                  <meshStandardMaterial color={C.cream} />
                </mesh>
                <mesh rotation={[0, 0, -0.35]} position={[0.35, 0, 0]}>
                  <boxGeometry args={[0.8, 0.04, 1.1]} />
                  <meshStandardMaterial color="#e2dccb" />
                </mesh>
              </group>
            )}
            {s.kind === 'arcade' && (
              <mesh position={[0, H + 0.13, 0]}>
                <boxGeometry args={[s.w * 0.98, 0.06, s.d * 0.98]} />
                <meshBasicMaterial color={C.orangeGlow} toneMapped={false} wireframe />
              </mesh>
            )}
            {s.kind === 'passport' && (
              <mesh position={[0, H + 0.35, 0]} rotation-x={-Math.PI / 2}>
                <torusGeometry args={[0.45, 0.06, 10, 40]} />
                <meshStandardMaterial color="#f6d38c" emissive="#e8ae45" emissiveIntensity={1.5} />
              </mesh>
            )}
          </>
        )}
      </group>

      {highlighted && <HighlightBeam h={H} w={s.w} />}

      {/* floating badge + label (DOM, so Arabic text is shaped perfectly) */}
      {s.kind !== 'hub' && (
        <Html position={[0, H + (s.kind === 'mentor' ? 1.7 : 1.4), 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="city3d-badge flex flex-col items-center gap-1" style={{ animationDelay: `${(order % 5) * 0.3}s` }}>
            {(showLabel || hover) && (
              <span className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold text-cream ${highlighted ? 'border-teal-glow bg-navy-night/90' : 'border-cream/25 bg-navy-night/85'}`}>
                {highlighted ? `★ ${label} · ${youLabel}` : label}
              </span>
            )}
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-base font-black shadow-lg ${
                s.kind === 'grade'
                  ? highlighted
                    ? 'border-white bg-teal-glow text-navy shadow-teal-glow/60'
                    : 'border-orange bg-cream text-navy'
                  : s.kind === 'game'
                    ? 'border-cream bg-orange text-navy'
                    : 'border-teal-glow bg-navy-night/90'
              }`}
            >
              {s.kind === 'grade' ? s.grade : s.emoji}
            </span>
          </div>
        </Html>
      )}
    </group>
  );
});

function BlinkLight({ position, color, phase = 0 }: { position: [number, number, number]; color: string; phase?: number }) {
  const m = useRef<THREE.MeshBasicMaterial>(null);
  const base = useMemo(() => new THREE.Color(color).multiplyScalar(3), [color]);
  useFrame(({ clock }) => {
    if (!m.current) return;
    const on = (clock.elapsedTime * 0.8 + phase * 0.37) % 1 < 0.18;
    m.current.color.copy(base).multiplyScalar(on ? 1 : 0.12);
  });
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.06, 10, 10]} />
      <meshBasicMaterial ref={m} toneMapped={false} />
    </mesh>
  );
}

function HighlightBeam({ h, w }: { h: number; w: number }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    const p = (clock.elapsedTime * 0.6) % 1;
    ring.current.scale.setScalar(1 + p * 1.6);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - p);
  });
  return (
    <group>
      <mesh position={[0, h + 6, 0]}>
        <cylinderGeometry args={[0.18, 0.6, 12, 24, 1, true]} />
        <meshBasicMaterial color={C.glow} transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={ring} position={[0, 0.03, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[w * 0.75, w * 0.85, 48]} />
        <meshBasicMaterial color={C.glow} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}

function Hub3D({ w, d, h, mats }: { w: number; d: number; h: number; mats: { all: THREE.Material[] } }) {
  const logo = useMemo(() => {
    const t = new THREE.TextureLoader().load(logoMarkDark);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const sign = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!sign.current) return;
    sign.current.position.y = h + 6.2 + Math.sin(clock.elapsedTime * 1.2) * 0.25;
    sign.current.rotation.y = Math.sin(clock.elapsedTime * 0.4) * 0.5 + Math.PI / 4;
  });
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, h / 2, 0]} material={mats.all}>
        <boxGeometry args={[w * 0.95, h, d * 0.95]} />
      </mesh>
      <mesh castShadow position={[0, h + 1.9, 0]} material={mats.all}>
        <boxGeometry args={[2.1, 3.8, 2.1]} />
      </mesh>
      {/* glowing edges of the tower */}
      {[[-1.06, -1.06], [1.06, -1.06], [-1.06, 1.06], [1.06, 1.06]].map(([ex, ez], k) => (
        <mesh key={k} position={[ex, h + 1.9, ez]}>
          <boxGeometry args={[0.06, 3.8, 0.06]} />
          <meshBasicMaterial color={C.glow} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, h + 3.9, 0]}>
        <boxGeometry args={[2.3, 0.14, 2.3]} />
        <meshBasicMaterial color={C.glow} toneMapped={false} />
      </mesh>
      <group ref={sign}>
        <mesh>
          <planeGeometry args={[3.2, 2]} />
          <meshBasicMaterial map={logo} transparent side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
      <Sparkles count={90} scale={[9, 2.5, 9]} position={[0, 1.2, 0]} size={3} speed={0.35} color="#47d6cc" />
      <pointLight position={[0, h + 4.5, 0]} color="#47d6cc" intensity={18} distance={14} decay={2} />
    </group>
  );
}

function MentorTower3D({ h }: { h: number }) {
  const rings = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (rings.current) rings.current.rotation.y += dt * 0.9;
  });
  return (
    <group>
      <mesh castShadow position={[0, h / 2, 0]}>
        <cylinderGeometry args={[0.32, 0.48, h, 16]} />
        <meshStandardMaterial color="#4b5aa0" roughness={0.5} metalness={0.2} />
      </mesh>
      <group ref={rings}>
        {[0.6, 0.9].map((r, k) => (
          <mesh key={k} position={[0, h * (0.82 - k * 0.12), 0]} rotation-x={Math.PI / 2 + (k ? 0.25 : -0.25)}>
            <torusGeometry args={[r, 0.03, 8, 48]} />
            <meshBasicMaterial color={k ? C.orangeGlow : C.glow} toneMapped={false} />
          </mesh>
        ))}
      </group>
      <BlinkLight position={[0, h + 0.15, 0]} color={C.orange} />
    </group>
  );
}

function Trees() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const r = rng(2024);
    const out: [number, number, number][] = [];
    const blocked = (i: number, j: number) =>
      SLOTS.some((s) => i > s.i - 0.8 && i < s.i + s.w + 0.6 && j > s.j - 0.8 && j < s.j + s.d + 0.6) ||
      [ROAD_A, ROAD_B].some((v) => (Math.abs(i - v) < 0.9 && j > ROAD_A - 1 && j < ROAD_B + 1) || (Math.abs(j - v) < 0.9 && i > ROAD_A - 1 && i < ROAD_B + 1)) ||
      Math.abs(i - HUB[0]) < 0.6 || Math.abs(j - HUB[1]) < 0.6;
    let guard = 0;
    while (out.length < 110 && guard++ < 5000) {
      const i = -4 + r() * 30;
      const j = -4 + r() * 30;
      if (!blocked(i, j) && !(i > 23.5 && j < 21)) out.push([i, j, 0.6 + r() * 0.6]);
    }
    return out;
  }, []);
  useEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach(([i, j, s], k) => {
      const [x, z] = toWorld(i, j);
      m.compose(new THREE.Vector3(x, 0.55 * s + 0.25, z), q, new THREE.Vector3(s, s * 1.25, s));
      ref.current?.setMatrixAt(k, m);
      m.compose(new THREE.Vector3(x, 0.15, z), q, new THREE.Vector3(1, s, 1));
      trunks.current?.setMatrixAt(k, m);
    });
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    if (trunks.current) trunks.current.instanceMatrix.needsUpdate = true;
  }, [spots]);
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, spots.length]} castShadow>
        <icosahedronGeometry args={[0.42, 1]} />
        <meshStandardMaterial color="#1b4a52" roughness={0.9} flatShading />
      </instancedMesh>
      <instancedMesh ref={trunks} args={[undefined, undefined, spots.length]}>
        <cylinderGeometry args={[0.05, 0.07, 0.3, 6]} />
        <meshStandardMaterial color="#0c2028" />
      </instancedMesh>
    </group>
  );
}

const VESTS = ['#e8ae45', '#2a9690', '#c9d84a', '#5866a8', '#f3f0e6'];

function Walkers() {
  const curves = useMemo(
    () =>
      SLOTS.filter((s) => s.kind !== 'hub')
        .slice(0, 16)
        .map((s) => {
          const pts = route(s);
          const c = new THREE.CurvePath<THREE.Vector3>();
          c.add(new THREE.LineCurve3(pts[0], pts[1]));
          c.add(new THREE.LineCurve3(pts[1], pts[2]));
          return c;
        }),
    [],
  );
  const bodies = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const colors = useMemo(() => curves.map((_, k) => new THREE.Color(VESTS[k % VESTS.length])), [curves]);
  useEffect(() => {
    colors.forEach((c, k) => bodies.current?.setColorAt(k, c));
    if (bodies.current?.instanceColor) bodies.current.instanceColor.needsUpdate = true;
  }, [colors]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    curves.forEach((c, k) => {
      const dur = 18 + (k % 6) * 4;
      const ph = ((t + k * 2.1) % dur) / dur;
      const p = ph < 0.5 ? ph * 2 : 2 - ph * 2; // walk there and back
      const pos = c.getPointAt(Math.min(0.999, Math.max(0.001, p)));
      const bob = Math.abs(Math.sin(t * 6 + k)) * 0.04;
      m.makeTranslation(pos.x + 0.25, 0.22 + bob, pos.z + 0.18);
      bodies.current?.setMatrixAt(k, m);
      m.makeTranslation(pos.x + 0.25, 0.44 + bob, pos.z + 0.18);
      heads.current?.setMatrixAt(k, m);
    });
    if (bodies.current) bodies.current.instanceMatrix.needsUpdate = true;
    if (heads.current) heads.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={bodies} args={[undefined, undefined, curves.length]} castShadow>
        <capsuleGeometry args={[0.07, 0.18, 4, 8]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, curves.length]}>
        <sphereGeometry args={[0.065, 10, 10]} />
        <meshStandardMaterial color="#f1d2b0" />
      </instancedMesh>
    </group>
  );
}

function Buses() {
  const path = useMemo(() => {
    const pts = [
      toWorld(ROAD_A, ROAD_A), toWorld(ROAD_B, ROAD_A), toWorld(ROAD_B, ROAD_B), toWorld(ROAD_A, ROAD_B), toWorld(ROAD_A, ROAD_A),
    ].map(([x, z]) => new THREE.Vector3(x, 0.16, z));
    const c = new THREE.CurvePath<THREE.Vector3>();
    for (let k = 0; k < pts.length - 1; k++) c.add(new THREE.LineCurve3(pts[k], pts[k + 1]));
    return c;
  }, []);
  const refs = useRef<THREE.Group[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((g, k) => {
      if (!g) return;
      const p = ((clock.elapsedTime / 39) + k / 3) % 1;
      const pos = path.getPointAt(p);
      const ahead = path.getPointAt((p + 0.004) % 1);
      g.position.copy(pos);
      g.lookAt(ahead.x, pos.y, ahead.z);
    });
  });
  return (
    <group>
      {[0, 1, 2].map((k) => (
        <group key={k} ref={(g) => (refs.current[k] = g!)}>
          <mesh castShadow>
            <boxGeometry args={[0.36, 0.3, 0.8]} />
            <meshStandardMaterial color={C.orange} roughness={0.4} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[0.37, 0.1, 0.62]} />
            <meshStandardMaterial color="#18303b" />
          </mesh>
          {[-0.11, 0.11].map((hx) => (
            <mesh key={hx} position={[hx, -0.05, 0.41]}>
              <sphereGeometry args={[0.035, 8, 8]} />
              <meshBasicMaterial color={new THREE.Color('#fff6d0').multiplyScalar(4)} toneMapped={false} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function Turbines() {
  const rotors = useRef<THREE.Group[]>([]);
  useFrame((_, dt) => rotors.current.forEach((r, k) => r && (r.rotation.z += dt * (1.1 + k * 0.2))));
  return (
    <group>
      {[[25.5, 2], [26.5, 7], [25.5, 12], [26.5, 17]].map(([i, j], k) => {
        const [x, z] = toWorld(i, j);
        const h = 3.5 + (k % 2) * 0.5;
        return (
          <group key={k} position={[x, 0, z]} rotation-y={Math.PI / 4}>
            <mesh castShadow position={[0, h / 2, 0]}>
              <cylinderGeometry args={[0.05, 0.1, h, 10]} />
              <meshStandardMaterial color="#dfe7ea" />
            </mesh>
            <group ref={(g) => (rotors.current[k] = g!)} position={[0, h, 0.12]}>
              {[0, 1, 2].map((b) => (
                <mesh key={b} rotation-z={(b * Math.PI * 2) / 3} position={[0, 0, 0]}>
                  <boxGeometry args={[0.07, 1.4, 0.02]} />
                  <meshStandardMaterial color="#f4f7f8" />
                </mesh>
              ))}
            </group>
            <BlinkLight position={[0, h + 0.12, 0]} color="#ff4d4d" phase={k} />
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------- scene
export interface City3DProps {
  labels: Record<BuildingKind, string>;
  gradeLabel: (n: number) => string;
  gameLabel?: (slot: number) => string;
  highlightGrade?: number | null;
  focus?: string | null;
  zoom?: number;
  interactive?: boolean;
  showLabels?: boolean;
  onSelect?: (slot: Slot) => void;
  rest?: { y: number; scale: number };
  className?: string;
}

function Scene({ labels, gradeLabel, gameLabel, highlightGrade, focus, zoom = 2.1, interactive, showLabels, onSelect, rest, hq }: City3DProps & { hq: boolean }) {
  const windows = useWindowSets();
  return (
    <>
      <color attach="background" args={[C.bg]} />
      <fog attach="fog" args={[C.bg, 62, 120]} />
      <hemisphereLight args={['#6fa3c0', '#13303c', 1.1]} />
      <ambientLight intensity={0.45} color="#9fc4d8" />
      <directionalLight
        position={[-14, 22, 10]}
        intensity={1.9}
        color="#bcd6ff"
        castShadow={hq}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-bias={-0.0006}
      />
      <Stars radius={60} depth={30} count={1500} factor={3} saturation={0} fade speed={0.6} />
      <Ground />
      <GlowPaths />
      <Trees />
      <Walkers />
      <Buses />
      <Turbines />
      {SLOTS.map((s, k) => {
        const highlighted = s.kind === 'grade' && s.grade === highlightGrade;
        return (
          <Building3D
            key={s.id}
            slot={s}
            order={k}
            label={s.kind === 'grade' ? gradeLabel(s.grade!) : s.kind === 'game' ? (gameLabel ? gameLabel(s.gameSlot!) : labels.game) : labels[s.kind]}
            highlighted={highlighted}
            dim={s.kind === 'grade' && highlightGrade != null && !highlighted}
            interactive={!!interactive}
            showLabel={!!showLabels || highlighted}
            youLabel={labels.grade}
            windows={windows}
            onSelect={onSelect}
          />
        );
      })}
      <CameraRig focus={focus} zoom={zoom} rest={rest} />
      {hq && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={0.9} luminanceThreshold={0.85} luminanceSmoothing={0.2} />
          <Vignette eskil={false} offset={0.25} darkness={0.6} />
        </EffectComposer>
      )}
    </>
  );
}

export default function City3D(props: City3DProps) {
  const [dpr, setDpr] = useState(1.5);
  const [hq, setHq] = useState(true);
  return (
    <div className={`h-full w-full ${props.className ?? ''}`} role="img" aria-label="PalMind 3D city">
      <Canvas
        shadows
        dpr={dpr}
        camera={{ fov: 32, near: 0.5, far: 200, position: [30, 32, 30] }}
        gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      >
        <PerformanceMonitor
          onDecline={() => {
            setDpr(1);
            setHq(false);
          }}
          onIncline={() => setDpr((d) => Math.min(1.75, d + 0.25))}
          flipflops={3}
          onFallback={() => {
            setDpr(1);
            setHq(false);
          }}
        >
          <Scene {...props} hq={hq} />
        </PerformanceMonitor>
      </Canvas>
    </div>
  );
}
