import { Modal } from '@/components/Modal/Modal';
import type { TimetableEntry } from '@/types';
import { CorrectionRequestForm } from '../shared/CorrectionRequestForm';

interface CorrectionModalProps {
  open: boolean;
  /** Entry to preselect (the class the teacher clicked). */
  entryId: number | undefined;
  entries: readonly TimetableEntry[];
  onClose: () => void;
}

/** "Request a correction" dialog. Closes after the request was sent. */
export function CorrectionModal({ open, entryId, entries, onClose }: CorrectionModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request a correction"
      description="The Department Head reviews every request."
    >
      <CorrectionRequestForm entries={entries} defaultEntryId={entryId} onSubmitted={onClose} />
    </Modal>
  );
}
