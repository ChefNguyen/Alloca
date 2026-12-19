import React, { useState } from 'react';
import { AccountAvatar } from '@/components/layout/AccountAvatar';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import { WorkspaceSelection } from '@/components/layout/WorkspaceSelection';
import { useWorkspaceTheme } from '@/lib/workspaceTheme';
import { ApiError } from '@/lib/api';
import { BUSINESS_ZONE } from '@/lib/bookingTime';
import { setWorkspaceMotionPreference, useWorkspaceMotionPreference } from '@/lib/workspaceMotionPreference';
import { useAuth } from '@/context/AuthContext';
import type { User } from '@/types/api';

const inputCls = 'workspace-settings-input';
const labelCls = 'workspace-settings-label';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const formatError = (err: unknown, fallback: string) => {
  if (err instanceof ApiError && err.fieldErrors.length > 0) {
    return err.fieldErrors[0].message;
  }
  return err instanceof Error ? err.message : fallback;
};

const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  m ? (
    <p className={`text-xs font-medium ${m.ok ? 'text-[color:var(--theme-success)]' : 'text-[color:var(--theme-danger)]'}`} role="status">
      {m.text}
    </p>
  ) : null;

export const Profile: React.FC = () => {
  const { user, updateProfile, changePassword } = useAuth();
  if (!user) return null;
  return <ProfileContent key={user.id} user={user} updateProfile={updateProfile} submitPassword={changePassword} />;
};

const ProfileContent: React.FC<{
  user: User;
  updateProfile: (changes: Pick<User, 'fullName' | 'email'>) => Promise<void>;
  submitPassword: (currentPassword: string, newPassword: string) => Promise<void>;
}> = ({ user, updateProfile, submitPassword }) => {
  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email);
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const reduceMotion = useWorkspaceMotionPreference();
  const [theme, selectTheme] = useWorkspaceTheme();

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const dirty = fullName.trim() !== user.fullName || email.trim() !== user.email;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return setProfileMsg({ ok: false, text: 'Full name is required.' });
    if (!EMAIL_RE.test(email.trim())) return setProfileMsg({ ok: false, text: 'Enter a valid email address.' });
    try {
      await updateProfile({ fullName: fullName.trim(), email: email.trim() });
      setProfileMsg({ ok: true, text: 'Profile updated.' });
    } catch (err) {
      setProfileMsg({ ok: false, text: formatError(err, 'Update failed.') });
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPw) return setPwMsg({ ok: false, text: 'Enter your current password.' });
    if (newPw.length < 8) return setPwMsg({ ok: false, text: 'New password must be at least 8 characters.' });
    if (newPw === currentPw) return setPwMsg({ ok: false, text: 'New password must differ from the current one.' });
    if (newPw !== confirmPw) return setPwMsg({ ok: false, text: 'Passwords do not match.' });
    try {
      await submitPassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setPwMsg({ ok: true, text: 'Password changed.' });
    } catch (err) {
      setPwMsg({ ok: false, text: formatError(err, 'Password change failed.') });
    }
  };

  return (
    <section className="planner-page workspace-settings" aria-label="Personal settings">
      <Reveal className="planner-surface workspace-panel">
        <h2>Profile</h2>
        <div className="workspace-settings-profile">
          <div className="workspace-profile-preview">
            <AccountAvatar name={user.fullName} />
            <strong>{user.fullName}</strong>
            <span>{user.department?.name || user.username}</span>
          </div>
          <form onSubmit={saveProfile} className="workspace-settings-form" aria-label="Edit profile">
            <div className="workspace-settings-fields">
              <div>
                <label className={labelCls} htmlFor="fullName">Full name</label>
                <input id="fullName" className={inputCls} value={fullName} onChange={(e) => { setFullName(e.target.value); setProfileMsg(null); }} />
              </div>
              <div>
                <label className={labelCls} htmlFor="email">Email</label>
                <input id="email" type="email" className={inputCls} value={email} onChange={(e) => { setEmail(e.target.value); setProfileMsg(null); }} />
              </div>
              <div>
                <label className={labelCls} htmlFor="profileUsername">Username</label>
                <input id="profileUsername" className={inputCls} value={user.username} readOnly />
              </div>
              <div>
                <label className={labelCls} htmlFor="profileRole">Role</label>
                <input id="profileRole" className={inputCls} value={user.role} readOnly />
              </div>
              <div>
                <label className={labelCls} htmlFor="profileDepartment">Department</label>
                <input id="profileDepartment" className={inputCls} value={user.department?.name ?? '—'} readOnly />
              </div>
              <div>
                <label className={labelCls} htmlFor="profileStatus">Status</label>
                <input id="profileStatus" className={inputCls} value={user.isActive ? 'Active' : 'Inactive'} readOnly />
              </div>
            </div>
            <p className="workspace-settings-note">Role, department and status are managed by an administrator.</p>
            <div className="workspace-settings-actions">
              <Msg m={profileMsg} />
              <button
                type="submit"
                disabled={!dirty}
                className="workspace-primary"
              >
                Save changes
              </button>
            </div>
          </form>
        </div>
      </Reveal>

      <div className="workspace-settings-grid">
        <Reveal index={1} className="planner-surface workspace-panel">
          <h2>Appearance</h2>
          <div className="workspace-theme-option">
            <div><strong>Theme</strong><p className="workspace-settings-note">Applies across Alloca and is saved in this browser.</p></div>
            <WorkspaceSelection label="Theme" value={theme} onChange={selectTheme}
              options={[{ key: 'system', label: 'System' }, { key: 'light', label: 'Light' }, { key: 'dark', label: 'Dark' }]} />
          </div>
          <label className="workspace-motion-option">
            <span><strong>Reduce motion</strong><small>Use brief fades across Alloca. Saved in this browser.</small></span>
            <input type="checkbox" role="switch" aria-label="Reduce motion" checked={reduceMotion}
              onChange={event => setWorkspaceMotionPreference(event.currentTarget.checked)} />
          </label>
        </Reveal>
        <Reveal index={2} className="planner-surface workspace-panel">
          <h2>Region</h2>
          <p className="workspace-settings-note">Booking time zone</p>
          <p>Indochina Time <span className="workspace-settings-note">(UTC+7 · {BUSINESS_ZONE})</span></p>
        </Reveal>
      </div>

      <Reveal index={3} className="planner-surface workspace-panel">
        <form onSubmit={changePassword} className="workspace-settings-form" aria-label="Change password">
          <h2>Change password</h2>
          <div className="workspace-settings-fields workspace-settings-password">
            <div>
              <label className={labelCls} htmlFor="currentPw">Current password</label>
              <input id="currentPw" type="password" autoComplete="current-password" className={inputCls} value={currentPw} onChange={(e) => { setCurrentPw(e.target.value); setPwMsg(null); }} />
            </div>
            <div>
              <label className={labelCls} htmlFor="newPw">New password</label>
              <input id="newPw" type="password" autoComplete="new-password" className={inputCls} value={newPw} onChange={(e) => { setNewPw(e.target.value); setPwMsg(null); }} />
            </div>
            <div>
              <label className={labelCls} htmlFor="confirmPw">Confirm new password</label>
              <input id="confirmPw" type="password" autoComplete="new-password" className={inputCls} value={confirmPw} onChange={(e) => { setConfirmPw(e.target.value); setPwMsg(null); }} />
            </div>
          </div>
          <div className="workspace-settings-actions">
            <Msg m={pwMsg} />
            <button type="submit" className="workspace-primary">
              Update password
            </button>
          </div>
        </form>
      </Reveal>
    </section>
  );
};
