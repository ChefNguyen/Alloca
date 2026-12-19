import { Children, isValidElement, useId, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { businessDate } from '@/lib/bookingTime';
import { popoverMotion, workspaceMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';

interface OptionProps {
  value?: string;
  disabled?: boolean;
  label?: string;
  children?: ReactNode;
}

function getOptions(children: ReactNode): { value: string; disabled?: boolean; text: string; group?: string }[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<OptionProps>(child)) return [];
    const { children, disabled, label, value } = child.props;
    if (child.type === 'optgroup') {
      return getOptions(children).map(option => ({ ...option, group: label, disabled: disabled || option.disabled }));
    }
    if (child.type !== 'option') return getOptions(children);
    const text = label ?? Children.toArray(children).join('');
    return [{ value: value ?? text, disabled, text }];
  });
}

export function WorkspaceSelect({ className = '', children, disabled, value, 'aria-label': label, ...props }: ComponentPropsWithoutRef<'select'>) {
  const control = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const valueId = useId();
  const reduced = useWorkspaceReducedMotion();
  const [open, setOpen] = useState(false);
  const options = getOptions(children);
  const selected = String(value ?? '');

  return <span className="workspace-field-control">
    <Menu.Root modal={false} open={open} onOpenChange={setOpen}>
      <Menu.Trigger ref={trigger} type="button" disabled={disabled} aria-label={label} aria-describedby={label ? valueId : undefined}
        className={`workspace-field-trigger ${className}`}>
        <span id={valueId}>{options.find(option => option.value === selected)?.text || 'Select an option'}</span>
        <motion.span aria-hidden="true" className="workspace-field-icon" initial={false}
          animate={{ rotate: open && !reduced ? 180 : 0 }}
          transition={{ duration: reduced ? 0 : workspaceMotion.micro, ease: workspaceMotion.enterEase }}>
          <ChevronDown size={15} />
        </motion.span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content asChild align="start" sideOffset={5} collisionPadding={8} aria-label={label}>
          <motion.div className="workspace-field-popup workspace-select-popup" {...popoverMotion(reduced)}>
            <Menu.RadioGroup value={selected} onValueChange={next => {
              const field = control.current;
              if (!field || field.value === next) return;
              field.value = next;
              field.dispatchEvent(new Event('change', { bubbles: true }));
            }}>
              {options.map((option, index) => <div key={option.value}>
                {option.group && options[index - 1]?.group !== option.group && <Menu.Label className="workspace-select-group">{option.group}</Menu.Label>}
                <Menu.RadioItem value={option.value} disabled={option.disabled} textValue={option.text}>
                  <span>{option.text}</span><Menu.ItemIndicator><Check size={15} aria-hidden="true" /></Menu.ItemIndicator>
                </Menu.RadioItem>
              </div>)}
            </Menu.RadioGroup>
          </motion.div>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
    <select {...props} ref={control} value={value} disabled={disabled} tabIndex={-1} aria-hidden="true" aria-label={label}
      className="workspace-field-native" onInvalid={event => { event.preventDefault(); trigger.current?.focus(); }}>
      {children}
    </select>
  </span>;
}

const displayDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const displayMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function moveMonth(month: string, amount: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

export function WorkspaceDate({ className = '', value, min, max, disabled, 'aria-label': label, ...props }: Omit<ComponentPropsWithoutRef<'input'>, 'type'>) {
  const control = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const valueId = useId();
  const reduced = useWorkspaceReducedMotion();
  const today = businessDate();
  const selected = String(value ?? '');
  const [month, setMonth] = useState((selected || today).slice(0, 7));
  const [open, setOpen] = useState(false);
  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(Date.parse(`${moveMonth(month, 1)}-01T00:00:00Z`) - 86_400_000).getUTCDate();

  const selectDate = (next: string) => {
    const field = control.current;
    if (field && field.value !== next) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, next);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setOpen(false);
  };

  return <span className="workspace-field-control">
    <Popover.Root open={open} onOpenChange={next => {
      if (next) setMonth((selected || today).slice(0, 7));
      setOpen(next);
    }}>
      <Popover.Trigger type="button" ref={trigger} disabled={disabled} aria-label={label} aria-describedby={label ? valueId : undefined}
        className={`workspace-field-trigger ${className}`}>
        <span id={valueId}>{selected ? displayDate.format(new Date(selected)) : 'Choose a date'}</span>
        <motion.span aria-hidden="true" className="workspace-field-icon" initial={false}
          animate={{ opacity: open ? .7 : 1 }} transition={{ duration: reduced ? workspaceMotion.reduced : workspaceMotion.micro, ease: workspaceMotion.enterEase }}>
          <CalendarDays size={16} />
        </motion.span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content asChild align="start" sideOffset={5} collisionPadding={8} aria-label={`${label ?? 'Date'} calendar`}>
          <motion.div className="workspace-field-popup workspace-date-popup" {...popoverMotion(reduced)}>
            <div className="workspace-date-navigation">
              <button type="button" aria-label="Previous month" disabled={!!min && month <= String(min).slice(0, 7)}
                onClick={() => setMonth(moveMonth(month, -1))}><ChevronLeft size={17} /></button>
              <strong aria-live="polite">{displayMonth.format(first)}</strong>
              <button type="button" aria-label="Next month" disabled={!!max && month >= String(max).slice(0, 7)}
                onClick={() => setMonth(moveMonth(month, 1))}><ChevronRight size={17} /></button>
            </div>
            <div className="workspace-date-grid">
              {weekdays.map(day => <span key={day} aria-hidden="true">{day}</span>)}
              {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
              {Array.from({ length: last }, (_, index) => {
                const date = `${month}-${String(index + 1).padStart(2, '0')}`;
                return <button key={date} type="button" aria-label={displayDate.format(new Date(date))}
                  aria-current={date === today ? 'date' : undefined} aria-pressed={date === selected}
                  disabled={(!!min && date < String(min)) || (!!max && date > String(max))}
                  onClick={() => selectDate(date)}>{index + 1}</button>;
              })}
            </div>
            {!props.required && selected && <button type="button" className="workspace-date-clear" onClick={() => selectDate('')}>Clear date</button>}
          </motion.div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
    <input {...props} ref={control} type="date" value={value} min={min} max={max} disabled={disabled}
      className="workspace-field-native" tabIndex={-1} aria-hidden="true" aria-label={label}
      onInvalid={event => { event.preventDefault(); trigger.current?.focus(); }} />
  </span>;
}
