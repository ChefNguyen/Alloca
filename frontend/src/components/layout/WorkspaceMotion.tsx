import { useEffect, type ReactNode } from 'react';
import { animate, motion, useIsPresent, useMotionValue, useTransform } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { cardDelay, metricStart, workspaceMotion } from '@/lib/workspaceMotion';

export function WorkspaceRoute({ children }: { children: ReactNode }) {
  const reduced = useWorkspaceReducedMotion();
  const present = useIsPresent();

  return <motion.div
    className="workspace-route"
    inert={!present}
    initial={{ opacity: 0 }}
    animate={{ opacity: 1, transition: { duration: reduced ? workspaceMotion.reduced : workspaceMotion.route, ease: workspaceMotion.enterEase } }}
    exit={{ opacity: 0, transition: { duration: reduced ? workspaceMotion.reduced : workspaceMotion.exit, ease: workspaceMotion.exitEase } }}
  >{children}</motion.div>;
}

interface RevealProps {
  children: ReactNode;
  className?: string;
  'aria-labelledby'?: string;
  index?: number;
  as?: 'div' | 'aside' | 'ul';
}

export function Reveal({ as = 'div', index = 0, children, ...props }: RevealProps) {
  const Tag = motion[as];
  const reduced = useWorkspaceReducedMotion();

  return <Tag
    {...props}
    initial={reduced ? { opacity: 0 } : { opacity: 0, y: workspaceMotion.offset, filter: workspaceMotion.blur }}
    animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
    transition={{
      duration: reduced ? workspaceMotion.reduced : workspaceMotion.card,
      delay: reduced ? 0 : cardDelay(index),
      ease: workspaceMotion.enterEase,
    }}
  >{children}</Tag>;
}

interface MetricProps {
  value: number;
  index: number;
  digits?: number;
  suffix?: string;
}

export function AnimatedMetric({ value, index, digits = 0, suffix = '' }: MetricProps) {
  const reduced = useWorkspaceReducedMotion();
  const count = useMotionValue(0);
  const formatted = useTransform(() => count.get().toFixed(digits) + suffix);
  const final = value.toFixed(digits) + suffix;

  useEffect(() => {
    if (reduced) { count.jump(value); return; }
    const animation = animate(count, value, {
      duration: workspaceMotion.count, delay: metricStart(index), ease: workspaceMotion.enterEase,
    });
    return () => animation.stop();
  }, [count, index, reduced, value]);

  return <span className="tabular-nums">
    {reduced ? final : <><span className="sr-only">{final}</span><motion.span aria-hidden="true">{formatted}</motion.span></>}
  </span>;
}
