import type { Id, IsoDate } from './common';

/** Table: AcademicSessions (FR-09). A term such as "Fall 2026"; sessions never overlap. */
export interface AcademicSession {
  session_id: Id;
  /** e.g. "Fall 2026". */
  name: string;
  start_date: IsoDate;
  end_date: IsoDate;
}
