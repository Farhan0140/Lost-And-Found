/**
 * Small helpers for the mouse effects (cursor glow, spotlight edges, 3D tilt).
 *
 *     const fancy = useFancyPointer();      true on a mouse/trackpad, unless the
 *                                           user asked for less motion
 *     <div className="fx-spot" onPointerMove={moveSpotlight}>…</div>
 *
 * Touch screens get none of these effects: there is no pointer to follow.
 */

import { useReducedMotion } from 'motion/react';
import { useSyncExternalStore } from 'react';

const FINE_POINTER = '(hover: hover) and (pointer: fine)';

function subscribeFinePointer(listener) {
	const query = window.matchMedia(FINE_POINTER);

	query.addEventListener('change', listener);

	return () => query.removeEventListener('change', listener);
}

function hasFinePointer() {
	return window.matchMedia(FINE_POINTER).matches;
}

/** A mouse or trackpad is used, and the user did not ask for reduced motion. */
export function useFancyPointer() {
	const fine = useSyncExternalStore(subscribeFinePointer, hasFinePointer, () => false);
	const reduceMotion = useReducedMotion();

	return fine && !reduceMotion;
}

/** Media query as a hook, e.g. useMediaQuery('(min-width: 1024px)'). */
export function useMediaQuery(query) {
	return useSyncExternalStore(
		(listener) => {
			const list = window.matchMedia(query);

			list.addEventListener('change', listener);

			return () => list.removeEventListener('change', listener);
		},
		() => window.matchMedia(query).matches,
		() => false,
	);
}

/** Pointer handler for elements with the "fx-spot" class: the edge glow follows the mouse. */
export function moveSpotlight(event) {
	if (event.pointerType !== 'mouse') {
		return;
	}

	const element = event.currentTarget;
	const rect = element.getBoundingClientRect();

	element.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
	element.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
}
