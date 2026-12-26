export const workspaceMotion = {
  micro: 0.16,
  popover: 0.14,
  exit: 0.1,
  card: 0.18,
  stagger: 0.045,
  route: 0.14,
  reduced: 0.06,
  count: 0.24,
  chart: 0.3,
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
export const chartStart = cardDelay(2) + workspaceMotion.card;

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
