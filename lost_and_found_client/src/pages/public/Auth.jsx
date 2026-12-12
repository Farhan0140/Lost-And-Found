/**
 * Log in + register, as one page with a sliding panel.
 *
 * /login and /register both show <AuthPage />; the address decides which form is in
 * front. On wide screens a coloured panel with the logo slides across and uncovers
 * the other form; on phones the forms slide sideways under a switch at the top.
 * Both forms stay filled in when you switch back and forth on a wide screen.
 *
 * Registration is checked against the (dummy) university database:
 * the student ID and national ID must match a record there.
 */

import clsx from 'clsx';
import {
	ArrowLeft,
	ArrowRight,
	BadgeCheck,
	Fingerprint,
	GraduationCap,
	LockKeyhole,
	Mail,
	ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';

import { Button } from '../../components/ui/Button.jsx';
import { Callout } from '../../components/ui/Feedback.jsx';
import { Field, Input, PasswordInput } from '../../components/ui/Form.jsx';
import { LockerLogo } from '../../components/ui/LockerLogo.jsx';
import { ApiError } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useFancyPointer, useMediaQuery } from '../../lib/fx.js';
import { usePageTitle } from '../../lib/hooks.js';

/** Only follow "next" links inside this app (never to another site). */
function safeNext(value) {
	return value && value.startsWith('/') && !value.startsWith('//') ? value : '/dashboard';
}

/** Server validation errors → { field: message } */
function fieldErrors(error) {
	if (!(error instanceof ApiError) || error.code !== 'VALIDATION_FAILED') {
		return {};
	}

	return Object.fromEntries(
		(error.details.fields ?? []).map((item) => [item.field, item.message]),
	);
}

// ─────────────────────────────────────────────────────────────
//  Login
// ─────────────────────────────────────────────────────────────

function LoginForm({ next }) {
	const { login } = useAuth();
	const navigate = useNavigate();

	const [form, setForm] = useState({ studentId: '', password: '' });
	const [error, setError] = useState(null);
	const [busy, setBusy] = useState(false);
	const [shake, setShake] = useState(0);

	const submit = async (event) => {
		event.preventDefault();
		setBusy(true);
		setError(null);

		try {
			const user = await login(form.studentId.trim(), form.password);

			toast.success(`Welcome back, ${user.fullName.split(' ')[0]}!`);
			navigate(next, { replace: true });
		} catch (caught) {
			setError(caught);
			setShake((value) => value + 1);
		} finally {
			setBusy(false);
		}
	};

	const errors = fieldErrors(error);

	return (
		<motion.form
			key={shake}
			animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}}
			transition={{ duration: 0.4 }}
			onSubmit={submit}
			className="space-y-4"
		>
			{error && !Object.keys(errors).length && <Callout tone="bad" title={error.message} />}

			<Field label="Student ID" error={errors.studentId}>
				<Input
					icon={GraduationCap}
					autoComplete="username"
					value={form.studentId}
					onChange={(event) => setForm({ ...form, studentId: event.target.value })}
					placeholder="e.g. 2125051001"
					required
				/>
			</Field>

			<Field label="Password" error={errors.password}>
				<PasswordInput
					autoComplete="current-password"
					value={form.password}
					onChange={(event) => setForm({ ...form, password: event.target.value })}
					required
				/>
			</Field>

			<Button
				type="submit"
				size="lg"
				className="w-full"
				loading={busy}
				iconRight={ArrowRight}
			>
				Log in
			</Button>

			<p className="text-center text-xs text-subtle">
				Forgot your password? Ask the admin desk to reset it.
			</p>
		</motion.form>
	);
}

// ─────────────────────────────────────────────────────────────
//  Register
// ─────────────────────────────────────────────────────────────

function passwordStrength(password) {
	let score = 0;

	if (password.length >= 8) score++;
	if (password.length >= 12) score++;
	if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
	if (/\d/.test(password)) score++;
	if (/[^A-Za-z0-9]/.test(password)) score++;

	return Math.min(4, score);
}

function RegisterForm({ next }) {
	const { register } = useAuth();
	const navigate = useNavigate();

	const [form, setForm] = useState({
		studentId: '',
		nationalId: '',
		email: '',
		password: '',
		confirm: '',
	});
	const [error, setError] = useState(null);
	const [busy, setBusy] = useState(false);

	const update = (key) => (event) => setForm({ ...form, [key]: event.target.value });

	const mismatch = form.confirm.length > 0 && form.confirm !== form.password;
	const strength = passwordStrength(form.password);

	const submit = async (event) => {
		event.preventDefault();

		if (form.password !== form.confirm) {
			setError(
				new ApiError(400, 'VALIDATION_FAILED', 'Passwords do not match.', {
					fields: [{ field: 'confirm', message: 'The passwords do not match.' }],
				}),
			);

			return;
		}

		setBusy(true);
		setError(null);

		try {
			const user = await register({
				studentId: form.studentId.trim(),
				nationalId: form.nationalId.trim(),
				email: form.email.trim(),
				password: form.password,
			});

			toast.success(`Welcome to SmartFind, ${user.fullName.split(' ')[0]}! 🎉`);
			navigate(next, { replace: true });
		} catch (caught) {
			setError(caught);
		} finally {
			setBusy(false);
		}
	};

	const errors = fieldErrors(error);

	return (
		<form onSubmit={submit} className="space-y-4">
			{error && !Object.keys(errors).length && <Callout tone="bad" title={error.message} />}

			<div className="grid gap-4 sm:grid-cols-2">
				<Field label="Student ID" error={errors.studentId} required>
					<Input
						icon={GraduationCap}
						value={form.studentId}
						onChange={update('studentId')}
						autoComplete="username"
						required
					/>
				</Field>

				<Field
					label="National ID"
					error={errors.nationalId}
					hint="10, 13 or 17 digits"
					required
				>
					<Input
						icon={Fingerprint}
						inputMode="numeric"
						value={form.nationalId}
						onChange={update('nationalId')}
						autoComplete="off"
						required
					/>
				</Field>
			</div>

			<Field label="Email" error={errors.email} required>
				<Input
					icon={Mail}
					type="email"
					value={form.email}
					onChange={update('email')}
					autoComplete="email"
					required
				/>
			</Field>

			<Field label="Password" error={errors.password} required>
				<PasswordInput
					value={form.password}
					onChange={update('password')}
					autoComplete="new-password"
					minLength={8}
					required
				/>
			</Field>

			{/* strength meter */}
			{form.password && (
				<div className="-mt-2 flex items-center gap-2">
					<div className="flex flex-1 gap-1">
						{[0, 1, 2, 3].map((index) => (
							<motion.span
								key={index}
								initial={false}
								animate={{ opacity: index < strength ? 1 : 0.25 }}
								className={clsx(
									'h-1.5 flex-1 rounded-full',
									strength <= 1 ? 'bg-bad' : strength === 2 ? 'bg-warn' : 'bg-ok',
								)}
							/>
						))}
					</div>
					<span className="w-16 text-right text-xs text-muted">
						{['Too weak', 'Weak', 'Okay', 'Good', 'Strong'][strength]}
					</span>
				</div>
			)}

			<Field
				label="Confirm password"
				error={errors.confirm ?? (mismatch ? 'The passwords do not match.' : null)}
				required
			>
				<PasswordInput
					value={form.confirm}
					onChange={update('confirm')}
					autoComplete="new-password"
					required
				/>
			</Field>

			<Button type="submit" size="lg" className="w-full" loading={busy} icon={BadgeCheck}>
				Verify & create account
			</Button>

			<p className="flex items-start gap-2 text-xs text-subtle">
				<ShieldCheck className="mt-px size-4 shrink-0 text-ok" aria-hidden />
				Your national ID is only used for this check and stored as a one-way hash — nobody
				can read it back.
			</p>
		</form>
	);
}

// ─────────────────────────────────────────────────────────────
//  The page with the sliding panel
// ─────────────────────────────────────────────────────────────

const TEXT = {
	login: {
		title: 'Welcome back',
		subtitle: 'Log in with your student ID.',
		pageTitle: 'Log in',
	},
	register: {
		title: 'Create your account',
		subtitle: 'We check your student ID and national ID against the university records.',
		pageTitle: 'Create account',
	},
};

const FEATURES = [
	{ icon: Fingerprint, title: 'University-verified', text: 'Student ID + national ID check' },
	{ icon: LockKeyhole, title: 'OTP-locked lockers', text: 'Single-use codes, 30 / 5 minutes' },
	{ icon: ShieldCheck, title: 'Private by design', text: 'No photos stored, hashed IDs' },
];

const SPRING = { type: 'spring', stiffness: 170, damping: 24, mass: 0.9 };

export function AuthPage() {
	const location = useLocation();
	const [params] = useSearchParams();
	const { isLoggedIn } = useAuth();

	const mode = location.pathname === '/register' ? 'register' : 'login';
	const next = safeNext(params.get('next'));

	// keep "?next=…" when switching between the two forms
	const query = params.get('next') ? `?next=${encodeURIComponent(next)}` : '';
	const links = { login: `/login${query}`, register: `/register${query}` };

	usePageTitle(TEXT[mode].pageTitle);

	const wide = useMediaQuery('(min-width: 1024px)');

	if (isLoggedIn) {
		return <Navigate to={next} replace />;
	}

	return (
		<div className="relative min-h-[calc(100vh-4rem)] overflow-hidden px-4 py-10 sm:px-6 lg:py-14">
			<div className="aurora" aria-hidden />
			<div
				className="bg-grid absolute inset-0 [mask-image:radial-gradient(70%_60%_at_50%_40%,black,transparent)]"
				aria-hidden
			/>

			{wide ? (
				<SlidingPanels mode={mode} next={next} links={links} />
			) : (
				<SlidingForms mode={mode} next={next} links={links} />
			)}
		</div>
	);
}

/** The heading and the form of one side. */
function FormPane({ mode, next, links, active }) {
	const text = TEXT[mode];

	return (
		<div className="w-full max-w-md">
			<h1 className="text-3xl font-extrabold tracking-tight text-ink">{text.title}</h1>
			<p className="mt-2 text-muted">{text.subtitle}</p>

			<div className="mt-8">
				{mode === 'login' ? <LoginForm next={next} /> : <RegisterForm next={next} />}
			</div>

			<p className="mt-6 text-center text-sm text-muted">
				{mode === 'login' ? 'New here? ' : 'Already registered? '}
				<Link
					to={mode === 'login' ? links.register : links.login}
					tabIndex={active ? undefined : -1}
					className="font-semibold text-brand-strong hover:underline"
				>
					{mode === 'login' ? 'Create an account' : 'Log in'}
				</Link>
			</p>
		</div>
	);
}

// ── wide screens: two forms side by side, a coloured panel covers one of them ──

function SlidingPanels({ mode, next, links }) {
	const isLogin = mode === 'login';

	return (
		<div className="relative mx-auto w-full max-w-5xl [perspective:1800px]">
			<motion.div
				initial={{ opacity: 0, y: 24, rotateX: 8 }}
				animate={{ opacity: 1, y: 0, rotateX: 0 }}
				transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
				className="relative grid min-h-[680px] grid-cols-2 overflow-hidden rounded-[28px] border border-line bg-surface shadow-lift"
			>
				{['login', 'register'].map((side) => {
					const active = side === mode;

					return (
						<motion.div
							key={side}
							inert={!active}
							aria-hidden={!active}
							initial={false}
							animate={{
								opacity: active ? 1 : 0,
								x: active ? 0 : side === 'login' ? 60 : -60,
								scale: active ? 1 : 0.96,
							}}
							transition={{
								...SPRING,
								opacity: { duration: 0.35, delay: active ? 0.2 : 0 },
							}}
							className="flex items-center justify-center px-12 py-12"
						>
							<FormPane mode={side} next={next} links={links} active={active} />
						</motion.div>
					);
				})}

				<OverlayPanel isLogin={isLogin} links={links} />
			</motion.div>
		</div>
	);
}

/** The coloured panel: covers the right half for "log in", the left half for "register". */
function OverlayPanel({ isLogin, links }) {
	const fancy = useFancyPointer();

	return (
		<motion.div
			initial={false}
			animate={{
				left: isLogin ? '50%' : '0%',
				// a short swing in 3D while it travels
				rotateY: [0, isLogin ? -10 : 10, 0],
			}}
			transition={{ left: SPRING, rotateY: { duration: 0.7, ease: 'easeInOut' } }}
			className="absolute inset-y-0 z-10 w-1/2 overflow-hidden bg-gradient-brand text-brand-ink"
			style={{
				borderRadius: isLogin ? '120px 0 0 120px' : '0 120px 120px 0',
				transition: 'border-radius 0.6s cubic-bezier(0.16, 1, 0.3, 1)',
			}}
		>
			{/* light shapes on the colour */}
			<div
				className="absolute -top-24 -right-16 size-72 rounded-full bg-white/25 blur-3xl"
				aria-hidden
			/>
			<div
				className="absolute -bottom-28 -left-10 size-80 rounded-full bg-black/10 blur-3xl"
				aria-hidden
			/>

			<AnimatePresence mode="wait" initial={false}>
				<motion.div
					key={isLogin ? 'to-register' : 'to-login'}
					initial={{ opacity: 0, x: isLogin ? 40 : -40 }}
					animate={{ opacity: 1, x: 0 }}
					exit={{ opacity: 0, x: isLogin ? -40 : 40 }}
					transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
					className="relative flex h-full flex-col items-center justify-center px-12 py-12 text-center"
				>
					<motion.div
						animate={fancy ? { y: [0, -6, 0], rotateY: [-6, 6, -6] } : undefined}
						transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
						className="[perspective:600px]"
					>
						<LockerLogo className="h-24 w-auto drop-shadow-[0_16px_24px_rgba(0,0,0,0.25)]" />
					</motion.div>

					<h2 className="mt-6 text-3xl font-extrabold tracking-tight">
						{isLogin ? 'New to SmartFind?' : 'Already have an account?'}
					</h2>
					<p className="mt-3 max-w-xs font-medium opacity-85">
						{isLogin
							? 'Create an account with your student ID and get your lost things back.'
							: 'Log in to follow your reports and collect your item from the locker.'}
					</p>

					{isLogin && (
						<ul className="mt-8 w-full max-w-xs space-y-3 text-left [perspective:900px]">
							{FEATURES.map((feature, index) => (
								<motion.li
									key={feature.title}
									initial={{ opacity: 0, rotateY: 35, x: 30 }}
									animate={{ opacity: 1, rotateY: 0, x: 0 }}
									transition={{ delay: 0.15 + index * 0.1, ...SPRING }}
									whileHover={
										fancy ? { scale: 1.04, rotateY: -6, z: 30 } : undefined
									}
									className="flex items-center gap-3 rounded-2xl border border-white/30 bg-white/20 p-3 backdrop-blur-sm"
								>
									<span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/35">
										<feature.icon className="size-5" aria-hidden />
									</span>
									<span>
										<span className="block text-sm font-bold">
											{feature.title}
										</span>
										<span className="block text-xs font-medium opacity-80">
											{feature.text}
										</span>
									</span>
								</motion.li>
							))}
						</ul>
					)}

					<Button
						as={Link}
						to={isLogin ? links.register : links.login}
						variant="outline"
						size="lg"
						icon={isLogin ? undefined : ArrowLeft}
						iconRight={isLogin ? ArrowRight : undefined}
						className="mt-8 border-2 !border-brand-ink/70 !text-brand-ink hover:!bg-white/20"
					>
						{isLogin ? 'Create an account' : 'Log in'}
					</Button>
				</motion.div>
			</AnimatePresence>
		</motion.div>
	);
}

// ── phones and tablets: a switch at the top, the forms slide sideways ──

function SlidingForms({ mode, next, links }) {
	const direction = mode === 'register' ? 1 : -1;

	return (
		<div className="relative mx-auto w-full max-w-md">
			<div className="mb-6 flex justify-center">
				<LockerLogo className="h-14 w-auto drop-shadow-[0_8px_14px_var(--glow)]" />
			</div>

			{/* the switch */}
			<div className="relative mb-6 grid grid-cols-2 rounded-2xl border border-line bg-surface p-1 shadow-card">
				{[
					['login', 'Log in'],
					['register', 'Create account'],
				].map(([key, label]) => (
					<Link
						key={key}
						to={links[key]}
						replace
						aria-current={mode === key ? 'page' : undefined}
						className={clsx(
							'relative z-10 rounded-xl py-2.5 text-center text-sm font-semibold transition-colors',
							mode === key ? 'text-brand-ink' : 'text-muted hover:text-ink',
						)}
					>
						{mode === key && (
							<motion.span
								layoutId="auth-switch"
								className="absolute inset-0 -z-10 rounded-xl bg-gradient-brand shadow-[0_6px_18px_-8px_var(--glow)]"
								transition={SPRING}
							/>
						)}
						{label}
					</Link>
				))}
			</div>

			<div className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-lift sm:p-8">
				<AnimatePresence mode="popLayout" initial={false} custom={direction}>
					<motion.div
						key={mode}
						custom={direction}
						variants={{
							enter: (dir) => ({ x: `${dir * 100}%`, opacity: 0, rotateY: dir * 20 }),
							center: { x: 0, opacity: 1, rotateY: 0 },
							exit: (dir) => ({
								x: `${dir * -100}%`,
								opacity: 0,
								rotateY: dir * -20,
							}),
						}}
						initial="enter"
						animate="center"
						exit="exit"
						transition={SPRING}
						style={{ transformPerspective: 1000 }}
					>
						<FormPane mode={mode} next={next} links={links} active />
					</motion.div>
				</AnimatePresence>
			</div>
		</div>
	);
}

/** Kept for the routes: both addresses show the same sliding page. */
export const Login = AuthPage;
export const Register = AuthPage;
