import type { MachineSetupMode } from '../api/types';

/**
 * CR-GOTC-04 — the two places a style is sewn, in the words the Machine setup toggle already
 * uses. The operation breakdown and the cone order are each made for one of them.
 */

export const SETUP_MODES: readonly MachineSetupMode[] = ['SAMPLE_ROOM', 'PRODUCTION_LINE'];

export const SETUP_MODE_LABEL: Readonly<Record<MachineSetupMode, string>> = {
  SAMPLE_ROOM: 'Sample room',
  PRODUCTION_LINE: 'Production line'
};

/** What the mode means for the machines — "Sample room — one machine of each type". */
export const SETUP_MODE_DETAIL: Readonly<Record<MachineSetupMode, string>> = {
  SAMPLE_ROOM: 'one machine of each type',
  PRODUCTION_LINE: 'machines per operation'
};

/** The breakdown sheet's address: `/garments/:id/breakdown?mode=production-line`. */
export const SETUP_MODE_SLUG: Readonly<Record<MachineSetupMode, string>> = {
  SAMPLE_ROOM: 'sample-room',
  PRODUCTION_LINE: 'production-line'
};

/** Anything but `production-line` is the sample room — the sheet the old address always printed. */
export function setupModeFromSlug(slug: string | null): MachineSetupMode {
  return slug === SETUP_MODE_SLUG.PRODUCTION_LINE ? 'PRODUCTION_LINE' : 'SAMPLE_ROOM';
}
