import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button';
import { Num } from '../../components/Num';
import { SETUP_MODE_SLUG } from '../../lib/setupMode';
import type { CalculationDTO, MachineSetupMode } from '../../api/types';
import styles from './DocumentOptions.module.css';

interface BreakdownOptionsProps {
  garmentId: string;
  calculation: CalculationDTO;
  onClose: () => void;
}

const CHOICES: ReadonlyArray<{ mode: MachineSetupMode; title: string; body: string; action: string }> = [
  {
    mode: 'SAMPLE_ROOM',
    title: 'Sample room',
    body: 'One machine of each type. Every operation in sequence, the machines the room needs, and the cones to mount on each machine — with a re-thread where a machine changes threads.',
    action: 'Sample room breakdown'
  },
  {
    mode: 'PRODUCTION_LINE',
    title: 'Production line',
    body: 'Every operation on its own machines, as set under Machine setup. Machines per operation, the machines on the line by type, and the cones to mount across the line.',
    action: 'Production line breakdown'
  }
];

/**
 * CR-GOTC-04 R1 — the operation breakdown is generated for the sample room or the production
 * line. Both open the same sheet at `/garments/:id/breakdown?mode=…`, which can switch between
 * them; the figures here are the calculation's, so the card and the sheet cannot disagree.
 */
export function BreakdownOptions({ garmentId, calculation, onClose }: BreakdownOptionsProps): JSX.Element {
  const navigate = useNavigate();
  const setup = calculation.machineSetup ?? null;

  return (
    <div className={styles.panel} role="group" aria-label="Operation breakdown for the sample room or the production line">
      <div className={styles.head}>
        <span>Operation breakdown — for the sample room or the production line?</span>
        <Button variant="quiet" onClick={onClose}>
          Close
        </Button>
      </div>

      <div className={styles.choices}>
        {CHOICES.map((choice) => {
          const figures = setup ? (choice.mode === 'SAMPLE_ROOM' ? setup.sampleRoom : setup.productionLine) : null;
          return (
            <div key={choice.mode} className={styles.choice}>
              <div className={styles.choiceTitle}>{choice.title}</div>
              <p className={styles.choiceBody}>{choice.body}</p>
              {figures ? (
                <div className={styles.figures}>
                  <span>
                    <span className={styles.figure}>
                      <Num value={figures.totalMachines ?? null} />
                    </span>{' '}
                    machines
                  </span>
                  <span>
                    <span className={styles.figure}>
                      <Num value={figures.totalCones} />
                    </span>{' '}
                    cones to mount
                  </span>
                </div>
              ) : null}
              <Button
                variant="ink"
                onClick={() => navigate(`/garments/${garmentId}/breakdown?mode=${SETUP_MODE_SLUG[choice.mode]}`)}
              >
                {choice.action}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
