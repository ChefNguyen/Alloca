import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Moon, Sun, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import { workspaceMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { useWorkspaceTheme } from '@/lib/workspaceTheme';
import loginWorkspaceImage from '@/assets/login-workspace.jpg';
import '@/components/layout/workspace.css';

export function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const reduced = useWorkspaceReducedMotion();
  const [theme, selectTheme] = useWorkspaceTheme();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isDarkTheme =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleToggleTheme = () => {
    selectTheme(isDarkTheme ? 'light' : 'dark');
  };

  const handlePasswordKeyEvent = (event: KeyboardEvent<HTMLInputElement>) => {
    if (typeof event.getModifierState === 'function') {
      setCapsLockOn(event.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(username.trim(), password);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="workspace workspace-login">
      <div className="login-stage">
        <Reveal as="aside" index={0} className="login-visual" aria-label="AllocaSpace workspace preview">
          <img
            src={loginWorkspaceImage}
            alt="Sunlit modern meeting room with a warm oak conference table"
            width={1400}
            height={1120}
            fetchPriority="high"
            className="login-visual-image"
          />
          <div className="login-visual-scrim" aria-hidden="true" />

          <div className="login-visual-top">
            <div className="login-visual-brand">
              <span className="login-visual-mark" aria-hidden="true">
                <img src="/favicon.svg" alt="" width={22} height={22} />
              </span>
              <span>
                Alloca<span className="login-visual-brand-accent">Space</span>
              </span>
            </div>
            <span className="login-visual-tag">Workspace scheduling</span>
          </div>

          <div className="login-visual-caption">
            <p className="login-visual-title">
              Every room, desk, and shared space in clear view
            </p>
            <p className="login-visual-sub">
              Coordinate floor availability, team schedules, and department resources from one calm workspace.
            </p>
          </div>
        </Reveal>
      </div>

      <Reveal as="div" index={1} className="login-studio">
        <header className="login-studio-bar">
          <div className="login-studio-context">
            <div className="workspace-brand login-mobile-brand">
              <img src="/favicon.svg" alt="" width={28} height={28} />
              <span>
                Alloca<span className="workspace-brand-accent">Space</span>
              </span>
            </div>
            <span className="login-studio-label">Organization access</span>
          </div>

          <button
            type="button"
            className="login-theme-toggle"
            onClick={handleToggleTheme}
            aria-label={isDarkTheme ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-pressed={isDarkTheme}
          >
            {isDarkTheme ? (
              <Sun size={15} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon size={15} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{isDarkTheme ? 'Light' : 'Dark'}</span>
          </button>
        </header>

        <div className="login-studio-main">
          <section className="login-form-inner" aria-labelledby="login-title">
            <div className="login-heading">
              <span className="login-accent-rule" aria-hidden="true" />
              <h1 id="login-title">Sign in</h1>
              <p>Enter your organization credentials to open the workspace schedule.</p>
            </div>

            <form className="login-form" onSubmit={handleSubmit}>
              <AnimatePresence initial={false}>
                {error && (
                  <motion.p
                    key="login-error"
                    role="alert"
                    className="login-error"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{
                      duration: reduced ? workspaceMotion.reduced : workspaceMotion.micro,
                      ease: workspaceMotion.enterEase,
                    }}
                  >
                    <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{error}</span>
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="login-field">
                <label htmlFor="login-username">Username</label>
                <div className="login-input-frame">
                  <User className="login-input-icon" size={16} strokeWidth={1.65} aria-hidden="true" />
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    placeholder="Enter your username"
                    required
                    value={username}
                    onChange={event => setUsername(event.target.value)}
                  />
                </div>
              </div>

              <div className="login-field">
                <div className="login-field-head">
                  <label htmlFor="login-password">Password</label>
                  <AnimatePresence initial={false}>
                    {capsLockOn && (
                      <motion.span
                        key="caps-lock"
                        className="login-capslock"
                        role="status"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{
                          duration: reduced ? workspaceMotion.reduced : workspaceMotion.micro,
                          ease: workspaceMotion.enterEase,
                        }}
                      >
                        Caps Lock is on
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
                <div className="login-input-frame login-password-frame">
                  <Lock className="login-input-icon" size={16} strokeWidth={1.65} aria-hidden="true" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    required
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    onKeyUp={handlePasswordKeyEvent}
                    onKeyDown={handlePasswordKeyEvent}
                    onBlur={() => setCapsLockOn(false)}
                  />
                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() => setShowPassword(current => !current)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <EyeOff size={16} strokeWidth={1.65} aria-hidden="true" />
                    ) : (
                      <Eye size={16} strokeWidth={1.65} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <motion.button
                type="submit"
                className="login-submit"
                disabled={submitting}
                whileTap={reduced || submitting ? undefined : { scale: 0.985 }}
                transition={workspaceMotion.pressSpring}
              >
                <span>{submitting ? 'Signing in…' : 'Sign in'}</span>
                {!submitting && (
                  <ArrowRight className="login-submit-arrow" size={16} strokeWidth={1.75} aria-hidden="true" />
                )}
              </motion.button>
            </form>
          </section>
        </div>

        <footer className="login-studio-footer">
          <p>Need access or a password reset? Contact your workspace administrator.</p>
          <span>AllocaSpace</span>
        </footer>
      </Reveal>
    </main>
  );
}
