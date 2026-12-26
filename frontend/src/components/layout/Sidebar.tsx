import { useEffect, useId } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { LogOut, UserRound } from 'lucide-react';
import { motion } from 'motion/react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { preloadRoleRoutes, preloadRoute } from '@/lib/routePreload';
import { popoverMotion, workspaceMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { AccountAvatar } from './AccountAvatar';
import { helpCenterLink, settingsLink, workspaceLinks } from './workspaceNavigation';

const liftTransition = { duration: workspaceMotion.micro, ease: workspaceMotion.enterEase };

export function Sidebar() {
  const { user, role, logout } = useAuth();
  const activeIndicator = useId();
  const reduced = useWorkspaceReducedMotion();
  const destinations = workspaceLinks(role);
  const settings = settingsLink(role);

  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    if (typeof window === 'undefined') return;
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(() => preloadRoleRoutes(role), { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(() => preloadRoleRoutes(role), 400);
    return () => window.clearTimeout(timer);
  }, [role]);

  return (
    <aside className="workspace-sidebar">
      <Link to="/" className="workspace-brand" aria-label="AllocaSpace home">
        <img src="/alloca-ant.svg" alt="" width={44} height={44} />
      </Link>

      <nav className="workspace-nav" aria-label="Main menu">
        <motion.div className="workspace-nav-links" layoutScroll>
          {destinations.map(({ to, label, Icon }) => (
            <motion.div key={to} whileHover={reduced ? undefined : 'lifted'}
              className={to === settings.to ? 'workspace-nav-settings' : undefined}>
              <NavLink end to={to} aria-label={label} title={label}
                onPointerEnter={() => preloadRoute(to)} onFocus={() => preloadRoute(to)}>
                {({ isActive }) => (
                  <motion.span className="workspace-nav-icon"
                    variants={reduced ? undefined : { lifted: { y: isActive ? 0 : workspaceMotion.navLift } }}
                    transition={liftTransition}>
                    {isActive && <motion.span aria-hidden="true" className="workspace-nav-indicator"
                      layoutId={reduced ? undefined : activeIndicator} transition={liftTransition} />}
                    <Icon size={20} aria-hidden="true" />
                  </motion.span>
                )}
              </NavLink>
            </motion.div>
          ))}
        </motion.div>
      </nav>

      <div className="workspace-sidebar-end">
        <button type="button" className="workspace-logout" onClick={logout} aria-label="Sign out" title="Sign out">
          <LogOut size={19} aria-hidden="true" />
        </button>

        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild>
            <button type="button" className="workspace-avatar-trigger" aria-label="Account menu" title="Account menu">
              <AccountAvatar name={user?.fullName} />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content side="right" align="end" sideOffset={10} collisionPadding={8} asChild>
              <motion.div className="workspace-popover workspace-account-menu" {...popoverMotion(reduced)}>
                <DropdownMenu.Label className="workspace-account-identity">
                  <AccountAvatar name={user?.fullName} />
                  <div><strong>{user?.fullName || user?.username || 'Account'}</strong>
                    {user?.email && <span>{user.email}</span>}
                  </div>
                </DropdownMenu.Label>
                <DropdownMenu.Separator className="workspace-account-divider" />
                {role === 'ADMIN' && <DropdownMenu.Item asChild>
                  <Link to="/profile"><UserRound size={17} aria-hidden="true" />My profile</Link>
                </DropdownMenu.Item>}
                {[settings, helpCenterLink].map(({ to, label, Icon }) => <DropdownMenu.Item key={to} asChild>
                  <Link to={to}><Icon size={17} aria-hidden="true" />{label}</Link>
                </DropdownMenu.Item>)}
                <DropdownMenu.Item onSelect={logout}><LogOut size={17} aria-hidden="true" />Sign out</DropdownMenu.Item>
              </motion.div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </aside>
  );
}
