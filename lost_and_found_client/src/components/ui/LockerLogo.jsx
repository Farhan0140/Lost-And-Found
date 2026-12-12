/**
 * The SmartFind logo: the locker cabinet with its kiosk, in three-quarter view.
 *
 *     <LockerLogo className="h-9 w-auto" />            static (header, sidebar)
 *     <LockerLogo animated className="h-20 w-auto" />  loading animation
 *
 * The colours come from the theme (--logo-* in styles/index.css): dark lockers on the
 * light theme, light lockers on the dark theme. When animated, the door of L1 swings
 * open and shut, the light inside pulses and the keypad blinks (styles in index.css;
 * they stand still for people who asked their system for less motion).
 *
 * public/logo-dark.svg and public/logo-light.svg are the same drawing as files.
 */

import clsx from 'clsx';
import { useId } from 'react';

// the keypad: 4 rows × 3 keys; the last one (#) is drawn in the main colour
const KEYS = [26.6, 28.6, 30.6, 32.6].flatMap((y, row) =>
	[45.75, 48.3, 50.85].map((x, column) => ({ x, y, last: row === 3 && column === 2 })),
);

export function LockerLogo({ animated = false, className, title }) {
	const glowId = useId();

	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="4 14 56 38"
			className={clsx(animated && 'locker-logo-animated', className)}
			role={title ? 'img' : undefined}
			aria-label={title}
			aria-hidden={title ? undefined : true}
		>
			<defs>
				<radialGradient id={glowId} cx=".45" cy=".35" r=".8">
					<stop offset="0" style={{ stopColor: 'var(--logo-glow-0)' }} />
					<stop offset="1" style={{ stopColor: 'var(--logo-glow-1)' }} />
				</radialGradient>
			</defs>

			<g transform="translate(1.6 .2)">
				{/* floor shadow + plinth */}
				<ellipse
					cx="31"
					cy="48.9"
					rx="24"
					ry="1.8"
					fill="#000"
					style={{ fillOpacity: 'var(--logo-shadow)' }}
				/>
				<path d="M7.75 44.4h36.5l4-3h-36.5z" style={{ fill: 'var(--logo-top)' }} />
				<path d="M44.25 44.4l4-3v3.2l-4 3z" style={{ fill: 'var(--logo-side)' }} />
				<rect
					x="7.75"
					y="44.4"
					width="36.5"
					height="3.2"
					rx="1"
					style={{ fill: 'var(--logo-body)' }}
				/>

				{/* cabinet: top, side, front */}
				<path d="M10 18h32l4-3H14z" style={{ fill: 'var(--logo-top)' }} />
				<path d="M42 18l4-3v26.5l-4 3z" style={{ fill: 'var(--logo-side)' }} />
				<rect
					x="10"
					y="18"
					width="32"
					height="26.5"
					rx="1.2"
					style={{ fill: 'var(--logo-body)' }}
				/>

				{/* L1: open and glowing */}
				<rect
					className="logo-glow"
					x="11.2"
					y="19.2"
					width="14.2"
					height="11.45"
					rx=".8"
					fill={`url(#${CSS.escape(glowId)})`}
				/>
				<path
					className="logo-spark"
					d="M17.6 21.8l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"
					style={{ fill: 'var(--logo-spark)' }}
				/>

				{animated ? (
					// a door that swings on the hinge at the left edge of the opening
					<g className="logo-door">
						<rect
							x="11.2"
							y="19.2"
							width="14.2"
							height="11.45"
							rx=".8"
							style={{ fill: 'var(--logo-door)' }}
						/>
						<rect
							x="12.9"
							y="20.5"
							width="7"
							height="1"
							rx=".5"
							style={{ fill: 'var(--brand)' }}
						/>
						<rect
							x="22.6"
							y="22.6"
							width=".9"
							height="4.4"
							rx=".45"
							style={{ fill: 'var(--logo-handle)' }}
						/>
					</g>
				) : (
					// the door already swung out
					<>
						<path
							d="M11.2 19.4 3.4 21.9v12.2l7.8-3.3z"
							style={{ fill: 'var(--logo-slab)' }}
						/>
						<path
							d="M4.8 21.5v12.4"
							style={{ stroke: 'var(--logo-side)' }}
							strokeWidth=".6"
						/>
						<rect
							x="5.4"
							y="25.6"
							width=".8"
							height="3.6"
							rx=".4"
							style={{ fill: 'var(--logo-handle)' }}
						/>
						<rect
							x="6.8"
							y="22.6"
							width="3.6"
							height=".9"
							rx=".45"
							style={{ fill: 'var(--brand)' }}
							transform="rotate(-17 8.6 23)"
						/>
					</>
				)}

				{/* L2 reserved, L3 free, L4 holding an item */}
				{[
					{ x: 26.9, y: 19.5, h: 10.85, color: 'var(--accent)' },
					{ x: 11.5, y: 32.15, h: 10.85, color: '#34d399' },
					{ x: 26.9, y: 32.15, h: 10.85, color: '#60a5fa' },
				].map((door) => (
					<g key={`${door.x}-${door.y}`}>
						<rect
							x={door.x}
							y={door.y}
							width="13.6"
							height={door.h}
							rx=".9"
							style={{ fill: 'var(--logo-door)' }}
						/>
						<rect
							x={door.x + 1.7}
							y={door.y + 1.3}
							width="7"
							height="1"
							rx=".5"
							style={{ fill: door.color }}
						/>
						<rect
							x={door.x + 10.7}
							y={door.y + 3.2}
							width=".9"
							height="4.4"
							rx=".45"
							style={{ fill: 'var(--logo-handle)' }}
						/>
						<circle
							cx={door.x + 11.15}
							cy={door.y + 9.1}
							r=".55"
							style={{ fill: door.color }}
						/>
					</g>
				))}

				{/* kiosk: top, side, front with LCD + 4 × 3 keypad */}
				<path d="M44.4 18.5h9.5l3.6-2.8h-9.5z" style={{ fill: 'var(--logo-top)' }} />
				<path d="M53.9 18.5l3.6-2.8v27.6l-3.6 3z" style={{ fill: 'var(--logo-kside)' }} />
				<rect
					x="44.4"
					y="18.5"
					width="9.5"
					height="28.2"
					rx="1.6"
					style={{ fill: 'var(--logo-kiosk)' }}
				/>
				<rect x="45.6" y="20.4" width="7.1" height="4.2" rx=".6" fill="#06121a" />
				<g className="logo-lcd">
					<rect x="46.4" y="21.5" width="5.5" height=".75" rx=".3" fill="#48cae4" />
					<rect x="46.9" y="23" width="4.5" height=".75" rx=".3" fill="#48cae4" />
				</g>

				<g className="logo-keys">
					{KEYS.map((key, index) => (
						<rect
							key={index}
							x={key.x}
							y={key.y}
							width="1.7"
							height="1.25"
							rx=".35"
							style={{
								fill: key.last ? 'var(--brand)' : 'var(--logo-key)',
								animationDelay: animated ? `${index * 0.1}s` : undefined,
							}}
						/>
					))}
				</g>
			</g>
		</svg>
	);
}
