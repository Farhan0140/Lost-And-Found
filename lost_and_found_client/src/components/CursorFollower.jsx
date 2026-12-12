/**
 * Mouse-following design (desktop only):
 *
 *   - a soft glow in the theme colours that drifts after the mouse, behind the content
 *   - a small ring that trails the normal pointer; it grows over buttons and links,
 *     hides over text fields (so typing positions stay precise) and pulses on click
 *
 * The normal arrow pointer always stays. Nothing is shown on touch screens or for
 * people who asked their system for less motion.
 */

import { useEffect, useRef, useState } from 'react';

import { useFancyPointer } from '../lib/fx.js';

const CLICKABLE =
	'a, button, [role="button"], [role="tab"], [role="radio"], [role="checkbox"], label, select, summary, [data-cursor="hover"]';
const TEXT_FIELD =
	'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), textarea, [contenteditable="true"]';

export function CursorFollower() {
	const fancy = useFancyPointer();

	if (!fancy) {
		return null;
	}

	return <Follower />;
}

function Follower() {
	const glow = useRef(null);
	const ring = useRef(null);

	const [mode, setMode] = useState('hidden'); // idle · hover · text · hidden (hidden until the mouse moves)
	const [pressed, setPressed] = useState(false);

	useEffect(() => {
		const target = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
		const ringPosition = { ...target };
		const glowPosition = { ...target };

		let frame = 0;
		let visible = false;

		const tick = () => {
			// the ring follows closely, the glow lazily
			ringPosition.x += (target.x - ringPosition.x) * 0.28;
			ringPosition.y += (target.y - ringPosition.y) * 0.28;
			glowPosition.x += (target.x - glowPosition.x) * 0.08;
			glowPosition.y += (target.y - glowPosition.y) * 0.08;

			if (ring.current) {
				ring.current.style.transform = `translate3d(${ringPosition.x}px, ${ringPosition.y}px, 0)`;
			}

			if (glow.current) {
				glow.current.style.transform = `translate3d(${glowPosition.x}px, ${glowPosition.y}px, 0)`;
			}

			frame = requestAnimationFrame(tick);
		};

		const onMove = (event) => {
			if (event.pointerType !== 'mouse') {
				return;
			}

			target.x = event.clientX;
			target.y = event.clientY;

			if (!visible) {
				// jump there on the first move, so the ring does not fly in from the middle
				visible = true;
				ringPosition.x = glowPosition.x = target.x;
				ringPosition.y = glowPosition.y = target.y;
			}

			const element = event.target instanceof Element ? event.target : null;

			if (element?.closest(TEXT_FIELD)) {
				setMode('text');
			} else if (element?.closest(CLICKABLE)) {
				setMode('hover');
			} else {
				setMode('idle');
			}
		};

		const onLeave = () => {
			visible = false;
			setMode('hidden');
		};

		const onDown = () => setPressed(true);
		const onUp = () => setPressed(false);

		frame = requestAnimationFrame(tick);

		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);

		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
		};
	}, []);

	const ringSize = mode === 'hover' ? 44 : 26;
	const ringScale = pressed ? 0.75 : 1;

	return (
		<>
			{/* the glow sits behind the page content (z-index -1) */}
			<div
				ref={glow}
				aria-hidden
				className="pointer-events-none fixed top-0 left-0 -z-10"
				style={{ willChange: 'transform' }}
			>
				<div
					className="size-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-30 blur-2xl"
					style={{
						background:
							'radial-gradient(circle, var(--glow) 0%, var(--glow-2) 35%, transparent 70%)',
					}}
				/>
			</div>

			{/* the ring trails the pointer, above everything */}
			<div
				ref={ring}
				aria-hidden
				className="pointer-events-none fixed top-0 left-0 z-[9999]"
				style={{ willChange: 'transform' }}
			>
				<div
					className="-translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-[width,height,opacity,background-color,border-color,scale] duration-200 ease-out"
					style={{
						width: ringSize,
						height: ringSize,
						scale: ringScale,
						opacity: mode === 'hidden' || mode === 'text' ? 0 : 1,
						borderColor:
							mode === 'hover'
								? 'var(--accent)'
								: 'color-mix(in oklab, var(--brand) 70%, transparent)',
						backgroundColor:
							mode === 'hover'
								? 'color-mix(in oklab, var(--accent) 14%, transparent)'
								: 'transparent',
					}}
				/>
			</div>
		</>
	);
}
