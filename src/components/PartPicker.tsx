import { Button } from './Button';
import { fieldStyles } from './Field';
import styles from './PartPicker.module.css';

/** Suggested parts are a frontend constant, not a collection. Users may type others. */
export const SUGGESTED_PARTS = [
  'Body',
  'Sleeve',
  'Neckband',
  'Collar',
  'Cuff',
  'Hood',
  'Pocket',
  'Hem',
  'Neck tape',
  'Placket',
  'Waistband',
  'Side panel'
];

interface PartPickerProps {
  parts: string[];
  /** The "Another part" draft — owned by the caller, like the parts. */
  custom: string;
  /** Names the fabric in the accessible labels: "fabric 2", "Rib 1×1". */
  label: string;
  /**
   * One call per change, carrying everything that changed. Adding a typed part moves it into
   * `parts` and empties `custom` together — two separate calls would each spread the same stale
   * row, and the second would put the part back out.
   */
  onChange: (patch: { parts?: string[]; custom?: string }) => void;
}

/**
 * The garment parts cut from one fabric: the suggested parts plus any typed ones, toggled on
 * and off, and a field for a part that is not suggested. The new-garment screen and, since
 * CR-GOTC-04 R4, the fabric panel on an existing style both use it, so the two read the same.
 */
export function PartPicker({ parts, custom, label, onChange }: PartPickerProps): JSX.Element {
  function toggle(part: string): void {
    onChange({ parts: parts.includes(part) ? parts.filter((entry) => entry !== part) : [...parts, part] });
  }

  function addCustom(): void {
    const part = custom.trim();
    if (part === '' || parts.includes(part)) {
      onChange({ custom: '' });
      return;
    }
    onChange({ parts: [...parts, part], custom: '' });
  }

  return (
    <div>
      <div className={styles.partsLabel}>
        Parts cut from it — {parts.length === 0 ? 'none yet' : `${parts.length} selected`}
      </div>
      <div className={styles.chips}>
        {[...SUGGESTED_PARTS, ...parts.filter((part) => !SUGGESTED_PARTS.includes(part))].map((part) => (
          <button
            key={part}
            type="button"
            className={`${styles.chip} ${parts.includes(part) ? styles.chipActive : ''}`}
            aria-pressed={parts.includes(part)}
            onClick={() => toggle(part)}
          >
            {part}
          </button>
        ))}
      </div>
      <div className={styles.customPart}>
        <input
          className={`${fieldStyles.input} ${styles.customInput}`}
          placeholder="Another part"
          aria-label={`Custom part for ${label}`}
          value={custom}
          onChange={(event) => onChange({ custom: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addCustom();
            }
          }}
        />
        <Button onClick={addCustom}>Add part</Button>
      </div>
    </div>
  );
}
