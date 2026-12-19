import { useId, type ReactNode } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import { workspaceMotion, workspacePressMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';

export function WorkspaceSelection<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { key: T; label: ReactNode }[];
  onChange: (key: T) => void;
}) {
  const id = useId();
  const reduced = useWorkspaceReducedMotion();

  return <LayoutGroup id={id}>
    <motion.div role="group" aria-label={label} className="workspace-selection" layoutScroll>
      {options.map(option => (
        <motion.button key={option.key} type="button" aria-pressed={option.key === value}
          onClick={() => onChange(option.key)} {...workspacePressMotion(reduced)}>
          {value === option.key && <motion.span className="workspace-selection-indicator" aria-hidden="true"
            layoutId={reduced ? undefined : 'selected'} initial={false}
            transition={{ duration: workspaceMotion.micro, ease: workspaceMotion.enterEase }} />}
          <span className="workspace-selection-label">{option.label}</span>
        </motion.button>
      ))}
    </motion.div>
  </LayoutGroup>;
}
