/**
 * The SmartFind logo (the locker cabinet with its kiosk) + small shared header bits.
 */

import clsx from 'clsx';
import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router';

import { useTheme } from '../../lib/theme.js';
import { LockerLogo } from '../ui/LockerLogo.jsx';

/** The locker logo; it tilts towards you in 3D when the mouse is over it. */
export function LogoMark({ className }) {
	return (
		<motion.span
			className={clsx('inline-flex shrink-0 [perspective:300px]', className)}
			whileHover="hover"
			initial="rest"
			aria-hidden
		>
			<motion.span
				className="inline-flex [transform-style:preserve-3d]"
				variants={{
					rest: { rotateY: 0, rotateX: 0, scale: 1 },
					hover: { rotateY: -18, rotateX: 8, scale: 1.08 },
				}}
				transition={{ type: 'spring', stiffness: 300, damping: 16 }}
			>
				<LockerLogo className="h-9 w-auto drop-shadow-[0_6px_10px_var(--glow)]" />
			</motion.span>
		</motion.span>
	);
}

export function Logo({ to = '/', className }) {
	return (
		<Link
			to={to}
			className={clsx('flex items-center gap-2.5', className)}
			aria-label="SmartFind home"
		>
			<LogoMark />
			<span className="text-lg font-extrabold tracking-tight text-ink">
				Smart<span className="text-gradient">Find</span>
			</span>
		</Link>
	);
}

export function ThemeToggle() {
	const { dark, toggle } = useTheme();

	return (
		<button
			type="button"
			onClick={toggle}
			className="relative grid size-10 place-items-center overflow-hidden rounded-xl text-muted transition-colors hover:bg-surface-2 hover:text-ink"
			aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
		>
			<AnimatePresence mode="wait" initial={false}>
				<motion.span
					key={dark ? 'moon' : 'sun'}
					initial={{ y: -20, rotate: -90, opacity: 0 }}
					animate={{ y: 0, rotate: 0, opacity: 1 }}
					exit={{ y: 20, rotate: 90, opacity: 0 }}
					transition={{ duration: 0.25 }}
				>
					{dark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
				</motion.span>
			</AnimatePresence>
		</button>
	);
}
