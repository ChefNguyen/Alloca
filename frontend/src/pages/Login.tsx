import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import '@/components/layout/workspace.css';

export function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
      <section className="planner-surface login-surface" aria-labelledby="login-title">
        <div className="workspace-brand"><img src="/favicon.svg" alt="" width={30} height={30} />
          <span>Alloca<span className="workspace-brand-accent">Space</span></span>
        </div>
        <h1 id="login-title">Sign in to Alloca</h1>
        <form onSubmit={handleSubmit}>
          {error && <p role="alert" className="login-error">{error}</p>}
          <label>Username<input autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} /></label>
          <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
          <button type="submit" className="workspace-primary" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  );
}
