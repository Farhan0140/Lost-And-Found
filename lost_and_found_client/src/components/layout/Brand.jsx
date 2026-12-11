/**
 * The SmartFind logo (the locker cabinet with its kiosk) + small shared header bits.
 */

import clsx from 'clsx';
import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router';

import { useTheme } from '../../lib/theme.js';

// The locker drawing comes in two finishes (public/logo-*.svg):
// dark lockers on the light theme, light lockers on the dark theme.
const LOGO_SRC = {
	light: '/logo-dark.svg',
	dark: '/logo-light.svg',
};

export function LogoMark({ className }) {
	const { dark } = useTheme();

	return (
		<motion.img
			src={dark ? LOGO_SRC.dark : LOGO_SRC.light}
			alt=""
			aria-hidden
			draggable={false}
			width={56}
			height={38}
			whileHover={{ rotate: -4, scale: 1.06 }}
			transition={{ type: 'spring', stiffness: 400, damping: 15 }}
			className={clsx('h-9 w-auto shrink-0 select-none', className)}
		/>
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
