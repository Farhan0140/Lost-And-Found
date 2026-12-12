/**
 * Surfaces.
 *
 *     <Card>…</Card>                       plain surface with border + shadow
 *     <Card interactive>…</Card>           tilts towards the mouse in 3D, lifts and glows
 *     <Card title="Lockers" action={…}>    with a header row
 *
 * Every card has a glowing edge that follows the mouse (fx-spot in styles/index.css).
 * The tilt is only used with a mouse and stops for people who asked for less motion.
 */

import clsx from 'clsx';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';

import { moveSpotlight, useFancyPointer } from '../../lib/fx.js';

// how far an interactive card leans (degrees)
const MAX_TILT = 5;

function useTilt(enabled) {
	const x = useMotionValue(0.5);
	const y = useMotionValue(0.5);

	const springX = useSpring(x, { stiffness: 220, damping: 22 });
	const springY = useSpring(y, { stiffness: 220, damping: 22 });

	const rotateX = useTransform(springY, [0, 1], [MAX_TILT, -MAX_TILT]);
	const rotateY = useTransform(springX, [0, 1], [-MAX_TILT, MAX_TILT]);

	const onMove = (event) => {
		if (!enabled) {
			return;
		}

		const rect = event.currentTarget.getBoundingClientRect();

		x.set((event.clientX - rect.left) / rect.width);
		y.set((event.clientY - rect.top) / rect.height);
	};

	const onLeave = () => {
		x.set(0.5);
		y.set(0.5);
	};

	return {
		style: enabled ? { rotateX, rotateY, transformPerspective: 1000 } : undefined,
		onMove,
		onLeave,
	};
}

export function Card({
	title,
	description,
	icon: Icon,
	action,
	interactive = false,
	padded = true,
	className,
	children,
	style,
	onPointerMove,
	onPointerLeave,
	...props
}) {
	const fancy = useFancyPointer();
	const tilt = useTilt(interactive && fancy);

	return (
		<motion.div
			whileHover={interactive ? { y: -4 } : undefined}
			transition={{ type: 'spring', stiffness: 320, damping: 24 }}
			style={{ ...tilt.style, ...style }}
			onPointerMove={(event) => {
				moveSpotlight(event);
				tilt.onMove(event);
				onPointerMove?.(event);
			}}
			onPointerLeave={(event) => {
				tilt.onLeave();
				onPointerLeave?.(event);
			}}
			className={clsx(
				'fx-spot relative rounded-2xl border border-line bg-surface shadow-card',
				interactive &&
					'cursor-pointer transition-[border-color,box-shadow] duration-300 hover:border-brand/50 hover:shadow-lift',
				className,
			)}
			{...props}
		>
			{(title || action) && (
				<div
					className={clsx(
						'flex items-start justify-between gap-4',
						padded ? 'px-5 pt-5' : 'px-5 py-4',
						!padded && 'border-b border-line',
					)}
				>
					<div className="flex min-w-0 items-start gap-3">
						{Icon && (
							<span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong">
								<Icon className="size-[18px]" aria-hidden />
							</span>
						)}

						<div className="min-w-0">
							{title && <h3 className="truncate font-semibold text-ink">{title}</h3>}
							{description && (
								<p className="mt-0.5 text-sm text-muted">{description}</p>
							)}
						</div>
					</div>

					{action && <div className="shrink-0">{action}</div>}
				</div>
			)}

			<div className={clsx(padded && 'p-5', padded && (title || action) && 'pt-4')}>
				{children}
			</div>
		</motion.div>
	);
}

/** Small label + value pair used in detail views. */
export function Detail({ label, children, className }) {
	return (
		<div className={className}>
			<dt className="text-xs font-medium uppercase tracking-wide text-subtle">{label}</dt>
			<dd className="mt-1 text-sm text-ink">{children ?? '—'}</dd>
		</div>
	);
}
