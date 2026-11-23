import type { Id, IsoDateTime } from './common';
import type { Role } from './user';

/** Old or new values of the fields that changed, e.g. { room: "Room 112" }. */
export type ChangeValues = Record<string, string | number | boolean | null>;

/** Table: ChangeHistory (NFR-10, BR-15). */
export interface ChangeHistory {
  change_id: Id;
  /** Null for timetable-level events such as approval or publishing. */
  entry_id: Id | null;
  changed_by: Id;
  old_values: ChangeValues;
  new_values: ChangeValues;
  changed_at: IsoDateTime;
  /** Joined display fields returned by the API. */
  changed_by_name?: string;
  changed_by_role?: Role;
  description?: string;
}

/** Query parameters for GET /change-history. */
export interface ChangeHistoryParams {
  page: number;
  page_size: number;
  timetable_id?: Id;
}
