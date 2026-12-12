/**
 * The smart-locker kiosk in 3D (react-three-fiber).
 *
 *     <LockerCabinet3D lockers={[{ label: 'L1', slot: 1, status: 'available', online: true }]}
 *         highlight="L1" demo onSelect={(label) => …} />
 *
 * - One door per locker, hinged on the left; it swings open smoothly.
 * - A status LED strip on each door uses the locker status colour.
 * - The highlighted locker pulses and its door opens (e.g. "your item is in L1").
 * - A locker under construction keeps its door shut and carries a red warning sign.
 * - `demo` opens random doors now and then (landing page).
 * - Drag to rotate (snaps back). Everything is built from primitives and canvas
 *   textures — no model or font files are downloaded.
 * - Kept sharp: rendered at 1.5–2.5× resolution, text drawn at 4× size, fine edge
 *   lines on the walls and doors, and studio reflections made from a few light panels
 *   in code (no image download).
 *
 * Loaded lazily through components/LockerScene.jsx (three.js is a big chunk).
 */

import {
	ContactShadows,
	Edges,
	Environment,
	Float,
	Lightformer,
	PresentationControls,
	RoundedBox,
	Sparkles,
} from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';

import { isUnderConstruction, lockerStatus } from '../../lib/statuses.js';

// ─────────────────────────────────────────────────────────────
//  Sizes (metres-ish; the camera is set up for these)
// ─────────────────────────────────────────────────────────────

const CELL_W = 1;
const CELL_H = 0.82;
const DEPTH = 0.9;
const WALL = 0.05;

// ─────────────────────────────────────────────────────────────
//  Palette per theme
// ─────────────────────────────────────────────────────────────

// main / highlight colours of the site palette (styles/index.css)
function palette(dark) {
	return dark
		? {
				body: '#1b2838',
				inside: '#0a1520',
				door: '#22344a',
				edge: '#48cae4',
				handle: '#c9d3de',
				label: '#e0e1dd',
				kiosk: '#15222f',
				key: '#2b3d54',
				lcd: '#48cae4',
				main: '#1b998b',
				highlight: '#48cae4',
				shadow: '#000000',
			}
		: {
				body: '#cbd5e1',
				inside: '#94a3b8',
				door: '#f8fafc',
				edge: '#0ea5e9',
				handle: '#334155',
				label: '#0f172a',
				kiosk: '#e2e8f0',
				key: '#cbd5e1',
				lcd: '#5ee7f7',
				main: '#0ea5e9',
				highlight: '#06b6d4',
				shadow: '#0f172a',
			};
}

// canvas textures are drawn this many times larger than their layout size, so text stays crisp
const TEXT_SCALE = 4;

// ─────────────────────────────────────────────────────────────
//  Canvas textures (labels + LCD), no font files needed
// ─────────────────────────────────────────────────────────────

function useTextTexture(
	text,
	{ color, background = null, width = 256, height = 128, size = 64, mono = false },
) {
	// accepts ['LINE 1', 'LINE 2'] or a plain string ("ENTER CODE", or with \n for two lines)
	const lines = Array.isArray(text) ? text : String(text ?? '').split('\n');
	const key = lines.join('\n');

	return useMemo(() => {
		const canvas = document.createElement('canvas');
		canvas.width = width * TEXT_SCALE;
		canvas.height = height * TEXT_SCALE;

		const context = canvas.getContext('2d');

		context.scale(TEXT_SCALE, TEXT_SCALE);

		if (background) {
			context.fillStyle = background;
			context.fillRect(0, 0, width, height);
		}

		context.fillStyle = color;
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		context.font = `700 ${size}px ${mono ? '"JetBrains Mono", monospace' : '"Plus Jakarta Sans", system-ui, sans-serif'}`;

		const lineHeight = size * 1.15;
		const top = height / 2 - ((lines.length - 1) * lineHeight) / 2;

		lines.forEach((line, index) => context.fillText(line, width / 2, top + index * lineHeight));

		const texture = new THREE.CanvasTexture(canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.anisotropy = 16;

		return texture;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key, color, background, width, height, size, mono]);
}

// ─────────────────────────────────────────────────────────────
//  Red "under construction" sign (drawn on a canvas, stuck on the door)
// ─────────────────────────────────────────────────────────────

const SIGN_W = 0.66;
const SIGN_H = 0.23;

function drawConstructionSign() {
	const canvas = document.createElement('canvas');
	const width = 660;
	const height = 230;

	canvas.width = width * 2;
	canvas.height = height * 2;

	const context = canvas.getContext('2d');

	context.scale(2, 2);

	// red plate with a white frame
	context.fillStyle = '#dc2626';
	context.fillRect(0, 0, width, height);
	context.strokeStyle = '#ffffff';
	context.lineWidth = 10;
	context.strokeRect(13, 13, width - 26, height - 26);

	// warning triangle
	context.fillStyle = '#ffffff';
	context.strokeStyle = '#ffffff';
	context.lineJoin = 'round';
	context.lineWidth = 14;
	context.beginPath();
	context.moveTo(112, 62);
	context.lineTo(174, 166);
	context.lineTo(50, 166);
	context.closePath();
	context.fill();
	context.stroke();

	context.fillStyle = '#dc2626';
	context.fillRect(105, 88, 14, 44);
	context.beginPath();
	context.arc(112, 150, 9, 0, Math.PI * 2);
	context.fill();

	// text
	context.fillStyle = '#ffffff';
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
	context.fillText('UNDER', 416, 84, 420);
	context.fillText('CONSTRUCTION', 416, 150, 420);

	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 16;

	return texture;
}

function ConstructionSign() {
	const texture = useMemo(drawConstructionSign, []);

	return (
		<mesh position={[-0.05, -0.21, 0.027]}>
			<planeGeometry args={[SIGN_W, SIGN_H]} />
			<meshBasicMaterial map={texture} toneMapped={false} />
		</mesh>
	);
}

// ─────────────────────────────────────────────────────────────
//  One locker (compartment + hinged door)
// ─────────────────────────────────────────────────────────────

function Locker({ locker, position, colors, open, highlight, interactive, onSelect }) {
	const hinge = useRef(null);
	const led = useRef(null);
	const item = useRef(null);

	const [hovered, setHovered] = useState(false);

	const status = lockerStatus(locker.status, locker.online);
	const labelTexture = useTextTexture([locker.label], { color: colors.label, size: 72 });

	const closedOff = isUnderConstruction(locker);

	const hasItem = ['occupied', 'needs_emptying'].includes(locker.status);

	// open = 100°, hover peeks 18° (a locker under construction never moves)
	const peeks = hovered && interactive && !closedOff;
	const target = open ? -1.75 : peeks ? -0.32 : 0;

	useFrame((state, delta) => {
		if (hinge.current) {
			hinge.current.rotation.y = THREE.MathUtils.damp(
				hinge.current.rotation.y,
				target,
				5,
				delta,
			);
		}

		if (led.current) {
			const pulse = highlight ? 1.6 + Math.sin(state.clock.elapsedTime * 5) * 0.9 : 1.1;

			led.current.emissiveIntensity = pulse;
		}

		if (item.current) {
			item.current.rotation.y += delta * 0.4;
		}
	});

	const width = CELL_W - WALL;
	const height = CELL_H - WALL;

	return (
		<group position={position}>
			{/* inside of the compartment */}
			<mesh position={[0, 0, -DEPTH / 2 + 0.03]}>
				<planeGeometry args={[width, height]} />
				<meshStandardMaterial color={colors.inside} roughness={0.9} />
			</mesh>

			{/* the stored item (a small glowing parcel) */}
			{hasItem && (
				<group ref={item} position={[0, -height / 2 + 0.17, -0.05]}>
					<RoundedBox args={[0.38, 0.28, 0.3]} radius={0.04}>
						<meshStandardMaterial
							color={status.color}
							roughness={0.4}
							metalness={0.1}
						/>
					</RoundedBox>
				</group>
			)}

			{/* inner light so an open locker glows in its status colour */}
			<pointLight
				position={[0, height / 2 - 0.1, 0]}
				color={status.color}
				intensity={open ? 1.8 : 0.0}
				distance={1.4}
			/>

			{/* door, hinged on the left edge */}
			<group ref={hinge} position={[-width / 2, 0, DEPTH / 2]}>
				<group position={[width / 2, 0, 0]}>
					<RoundedBox
						args={[width - 0.02, height - 0.02, 0.045]}
						radius={0.008}
						smoothness={2}
						onPointerOver={(event) => {
							if (!interactive) {
								return;
							}

							event.stopPropagation();
							setHovered(true);
							document.body.style.cursor = 'pointer';
						}}
						onPointerOut={() => {
							setHovered(false);
							document.body.style.cursor = '';
						}}
						onClick={(event) => {
							if (!interactive) {
								return;
							}

							event.stopPropagation();
							onSelect?.(locker.label);
						}}
					>
						<meshStandardMaterial
							color={colors.door}
							metalness={0.6}
							roughness={0.22}
							envMapIntensity={1.1}
							emissive={highlight ? status.color : '#000000'}
							emissiveIntensity={highlight ? 0.12 : 0}
						/>
						<Edges
							threshold={30}
							color={hovered || highlight ? colors.edge : colors.body}
						/>
					</RoundedBox>

					{/* label */}
					<mesh position={[-0.05, closedOff ? 0.06 : 0.02, 0.026]}>
						<planeGeometry args={[0.42, 0.21]} />
						<meshBasicMaterial
							map={labelTexture}
							transparent
							opacity={closedOff ? 0.55 : 1}
							toneMapped={false}
						/>
					</mesh>

					{closedOff && <ConstructionSign />}

					{/* status LED strip */}
					<mesh position={[-0.05, height / 2 - 0.1, 0.026]}>
						<boxGeometry args={[0.5, 0.035, 0.01]} />
						<meshStandardMaterial
							ref={led}
							color={status.color}
							emissive={status.color}
							emissiveIntensity={1.1}
							toneMapped={false}
						/>
					</mesh>

					{/* handle */}
					<mesh position={[width / 2 - 0.12, 0, 0.05]}>
						<boxGeometry args={[0.035, 0.26, 0.04]} />
						<meshStandardMaterial
							color={colors.handle}
							metalness={0.9}
							roughness={0.2}
						/>
					</mesh>

					{/* keyhole / sensor dot */}
					<mesh position={[width / 2 - 0.12, -0.2, 0.03]}>
						<circleGeometry args={[0.022, 20]} />
						<meshStandardMaterial
							color={status.color}
							emissive={status.color}
							emissiveIntensity={0.8}
							toneMapped={false}
						/>
					</mesh>
				</group>
			</group>
		</group>
	);
}

// ─────────────────────────────────────────────────────────────
//  The kiosk panel (LCD + keypad) next to the lockers
// ─────────────────────────────────────────────────────────────

function KioskPanel({ position, height, colors, message }) {
	const lcd = useTextTexture(message, {
		color: colors.lcd,
		background: '#06121a',
		width: 320,
		height: 160,
		size: 30,
		mono: true,
	});

	const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

	return (
		<group position={position}>
			<RoundedBox
				args={[0.62, height, DEPTH * 0.7]}
				radius={0.04}
				position={[0, 0, -DEPTH * 0.15]}
			>
				<meshStandardMaterial color={colors.kiosk} metalness={0.4} roughness={0.45} />
			</RoundedBox>

			{/* LCD */}
			<mesh position={[0, height / 2 - 0.28, DEPTH * 0.2 + 0.005]}>
				<planeGeometry args={[0.48, 0.24]} />
				<meshBasicMaterial map={lcd} toneMapped={false} />
			</mesh>

			{/* keypad 4 × 3 */}
			{keys.map((key, index) => {
				const column = index % 3;
				const row = Math.floor(index / 3);

				return (
					<RoundedBox
						key={key}
						args={[0.12, 0.09, 0.03]}
						radius={0.015}
						position={[
							(column - 1) * 0.15,
							height / 2 - 0.58 - row * 0.12,
							DEPTH * 0.2 + 0.015,
						]}
					>
						<meshStandardMaterial
							color={key === '#' ? colors.main : colors.key}
							emissive={key === '#' ? colors.main : '#000000'}
							emissiveIntensity={key === '#' ? 0.6 : 0}
							metalness={0.3}
							roughness={0.5}
						/>
					</RoundedBox>
				);
			})}
		</group>
	);
}

// ─────────────────────────────────────────────────────────────
//  Cabinet (walls + lockers + kiosk)
// ─────────────────────────────────────────────────────────────

function Cabinet({ lockers, dark, highlight, demo, interactive, onSelect, kioskMessage }) {
	const colors = palette(dark);

	const columns = lockers.length <= 4 ? 2 : 4;
	const rows = Math.max(1, Math.ceil(lockers.length / columns));

	const width = columns * CELL_W;
	const height = rows * CELL_H;

	// ── demo: open a random door every few seconds ──
	const [demoOpen, setDemoOpen] = useState(null);

	useEffect(() => {
		if (!demo || lockers.length === 0) {
			return undefined;
		}

		const timer = setInterval(() => {
			setDemoOpen((current) => {
				if (current) {
					return null;
				}

				// only doors that really open
				const usable = lockers.filter((locker) => !isUnderConstruction(locker));

				return usable[Math.floor(Math.random() * usable.length)]?.label ?? null;
			});
		}, 2200);

		return () => clearInterval(timer);
	}, [demo, lockers]);

	const walls = useMemo(() => {
		const list = [];

		// outer walls
		list.push({
			args: [width + WALL * 2, WALL, DEPTH],
			position: [0, height / 2 + WALL / 2, 0],
		});
		list.push({
			args: [width + WALL * 2, WALL, DEPTH],
			position: [0, -height / 2 - WALL / 2, 0],
		});
		list.push({ args: [WALL, height, DEPTH], position: [-width / 2 - WALL / 2, 0, 0] });
		list.push({ args: [WALL, height, DEPTH], position: [width / 2 + WALL / 2, 0, 0] });
		list.push({ args: [width, height, WALL], position: [0, 0, -DEPTH / 2] });

		// dividers
		for (let column = 1; column < columns; column++) {
			list.push({
				args: [WALL, height, DEPTH],
				position: [-width / 2 + column * CELL_W, 0, 0],
			});
		}

		for (let row = 1; row < rows; row++) {
			list.push({ args: [width, WALL, DEPTH], position: [0, height / 2 - row * CELL_H, 0] });
		}

		return list;
	}, [width, height, columns, rows]);

	return (
		<group position={[-0.36, 0, 0]}>
			{walls.map((wall, index) => (
				<mesh key={index} position={wall.position}>
					<boxGeometry args={wall.args} />
					<meshStandardMaterial
						color={colors.body}
						metalness={0.55}
						roughness={0.3}
						envMapIntensity={1}
					/>
					<Edges color={colors.edge} transparent opacity={0.35} />
				</mesh>
			))}

			{/* plinth */}
			<RoundedBox
				args={[width + 0.3, 0.14, DEPTH + 0.1]}
				radius={0.04}
				position={[0, -height / 2 - 0.14, 0]}
			>
				<meshStandardMaterial color={colors.body} metalness={0.6} roughness={0.35} />
			</RoundedBox>

			{lockers.map((locker, index) => {
				const column = index % columns;
				const row = Math.floor(index / columns);

				return (
					<Locker
						key={locker.label}
						locker={locker}
						colors={colors}
						position={[
							-width / 2 + CELL_W / 2 + column * CELL_W,
							height / 2 - CELL_H / 2 - row * CELL_H,
							0,
						]}
						open={
							!isUnderConstruction(locker) &&
							(locker.label === highlight ||
								locker.label === demoOpen ||
								locker.status === 'open_unresolved')
						}
						highlight={locker.label === highlight}
						interactive={interactive}
						onSelect={onSelect}
					/>
				);
			})}

			<KioskPanel
				position={[width / 2 + 0.45, -0.03, 0]}
				height={Math.max(height, 1.5)}
				colors={colors}
				message={kioskMessage}
			/>
		</group>
	);
}

// ─────────────────────────────────────────────────────────────
//  Canvas
// ─────────────────────────────────────────────────────────────

const CAMERA_FOV = 35;

/**
 * Moves the camera back on narrow screens, so that the sides of the cabinet (and the
 * lockers on the left) are never cut off. Wide screens keep the normal distance.
 */
function FitCamera({ position, columns }) {
	const camera = useThree((state) => state.camera);
	const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height));

	const [x, y, z] = position;

	useLayoutEffect(() => {
		// the cabinet + the kiosk panel beside it + a little space
		const sceneWidth = columns * CELL_W + 1.5;
		const viewWidthPerUnit = 2 * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2)) * aspect;

		// measured to the front of the cabinet, which is closer than its centre
		const needed = sceneWidth / viewWidthPerUnit + DEPTH / 2;
		const scale = Math.max(1, needed / z);

		camera.position.set(x * scale, y * scale, z * scale);
		camera.updateProjectionMatrix();
	}, [camera, aspect, columns, x, y, z]);

	return null;
}

export default function LockerCabinet3D({
	lockers,
	dark = true,
	highlight = null,
	demo = false,
	interactive = true,
	floating = true,
	sparkles = false,
	onSelect,
	kioskMessage = ['SMARTFIND', 'ENTER CODE'],
	reduceMotion = false,
}) {
	const columns = lockers.length <= 4 ? 2 : 4;
	const rows = Math.max(1, Math.ceil(lockers.length / columns));

	// pull the camera back for bigger cabinets
	const distance = 4.6 + Math.max(columns - 2, rows - 2) * 0.9;
	const cameraPosition = [0.4, 0.5, distance];

	const scene = (
		<Cabinet
			lockers={lockers}
			dark={dark}
			highlight={highlight}
			demo={demo && !reduceMotion}
			interactive={interactive}
			onSelect={onSelect}
			kioskMessage={kioskMessage}
		/>
	);

	return (
		<Canvas
			dpr={[1.5, 2.5]}
			camera={{ position: cameraPosition, fov: CAMERA_FOV }}
			gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
			aria-label="3D view of the smart lockers"
		>
			<FitCamera position={cameraPosition} columns={columns} />

			<ambientLight intensity={dark ? 0.55 : 0.9} />
			<directionalLight position={[3, 5, 4]} intensity={dark ? 1.3 : 1.6} />
			<pointLight
				position={[-4, 1, 3]}
				intensity={dark ? 14 : 6}
				color={palette(dark).main}
				distance={12}
			/>
			<pointLight
				position={[4, -1, 3]}
				intensity={dark ? 10 : 4}
				color={palette(dark).highlight}
				distance={12}
			/>

			{/* studio reflections for the metal: a few light panels, made in code */}
			<Environment resolution={256} frames={1}>
				<Lightformer intensity={2} position={[0, 4, 3]} scale={[8, 2, 1]} />
				<Lightformer
					intensity={1.2}
					position={[-5, 1, 2]}
					rotation-y={Math.PI / 2}
					scale={[4, 4, 1]}
				/>
				<Lightformer
					intensity={1.5}
					color={palette(dark).highlight}
					position={[5, 0, 1]}
					rotation-y={-Math.PI / 2}
					scale={[3, 5, 1]}
				/>
			</Environment>

			<PresentationControls
				global={false}
				cursor={interactive}
				snap
				speed={1.4}
				zoom={1}
				rotation={[0.08, -0.32, 0]}
				polar={[-0.25, 0.25]}
				azimuth={[-0.75, 0.75]}
			>
				{floating && !reduceMotion ? (
					<Float speed={1.6} rotationIntensity={0.15} floatIntensity={0.35}>
						{scene}
					</Float>
				) : (
					scene
				)}
			</PresentationControls>

			{sparkles && !reduceMotion && (
				<Sparkles
					count={40}
					scale={[6, 4, 3]}
					size={2.2}
					speed={0.35}
					color={palette(dark).highlight}
				/>
			)}

			<ContactShadows
				position={[0, -(rows * CELL_H) / 2 - 0.3, 0]}
				opacity={dark ? 0.55 : 0.3}
				scale={8}
				blur={2.2}
				far={3}
				resolution={1024}
				color={palette(dark).shadow}
			/>
		</Canvas>
	);
}
