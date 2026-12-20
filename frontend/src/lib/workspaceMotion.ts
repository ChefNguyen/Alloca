export const workspaceMotion = {
  micro: 0.18,
  popover: 0.16,
  exit: 0.15,
  card: 0.22,
  stagger: 0.07,
  route: 0.18,
  reduced: 0.08,
  count: 0.28,
  chart: 0.4,
  offset: 12,
  navLift: -4,
  blur: 'blur(3px)',
  enterEase: 'easeOut',
  exitEase: 'easeIn',
  cssEase: 'ease-out',
  pressScale: 0.96,
  pressSpring: { type: 'spring', duration: 0.2, bounce: 0 } as const,
} as const;

export const cardDelay = (index: number) => Math.min(index, 4) * workspaceMotion.stagger;
export const metricStart = (index: number) => cardDelay(index) + workspaceMotion.card;
export const chartStart = metricStart(3) + workspaceMotion.count;

export function workspacePressMotion(reduced: boolean) {
  return reduced ? {} : {
    whileTap: { scale: workspaceMotion.pressScale },
    transition: workspaceMotion.pressSpring,
  };
}

export function popoverMotion(reduced: boolean) {
  return {
    initial: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 },
    animate: reduced ? { opacity: 1 } : { opacity: 1, scale: 1 },
    transition: { duration: reduced ? workspaceMotion.reduced : workspaceMotion.popover, ease: workspaceMotion.enterEase },
  };
}
