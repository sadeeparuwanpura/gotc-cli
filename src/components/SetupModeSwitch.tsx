import { SETUP_MODES, SETUP_MODE_DETAIL, SETUP_MODE_LABEL } from '../lib/setupMode';
import type { MachineSetupMode } from '../api/types';
import styles from './SetupModeSwitch.module.css';

/**
 * Sample room / production line — the garment screen's Machine setup toggle, and since
 * CR-GOTC-04 R1 the operation breakdown sheet's too, so the two always read the same.
 */
export function SetupModeSwitch({
  mode,
  onChange,
  short = false
}: {
  mode: MachineSetupMode;
  onChange: (mode: MachineSetupMode) => void;
  /** "Sample room" rather than "Sample room — one machine of each type", for tight chrome. */
  short?: boolean;
}): JSX.Element {
  return (
    <div className={styles.row} role="group" aria-label="Sample room or production line">
      {SETUP_MODES.map((option) => (
        <button
          key={option}
          type="button"
          className={`${styles.button} ${mode === option ? styles.active : ''}`}
          aria-pressed={mode === option}
          onClick={() => onChange(option)}
        >
          {short ? SETUP_MODE_LABEL[option] : `${SETUP_MODE_LABEL[option]} — ${SETUP_MODE_DETAIL[option]}`}
        </button>
      ))}
    </div>
  );
}
