import React from 'react';
import { Avatar, Tooltip } from '@/shared/components/ui';
import { AutomatedIdentityBadge } from '@/shared/components/ui/AutomatedIdentityBadge';
import { calculateTimeSince, formatDate, getObjectiveTypeOfActivity } from '@/shared/utils';
import { parseFinishDate } from '@/shared/utils/parse-finish-date';
import { getAreaLabel } from '../../utils/objectiveHelpers';
import { localDay, taskPriorityName, taskStateLabel } from '../../utils/taskDisplay';
import { ObjectiveComment } from '../ObjectiveComment';
import styles from './ObjectiveHistoryList.module.scss';
import type { ObjectiveActivity } from '@/shared/types';

interface ObjectiveHistoryListProps {
  readonly objectiveActivity: ObjectiveActivity[];
  readonly objectiveId: number;
}

/** A changed value as the screen names it: states, areas, priorities and dates. */
function activityValue(type: string, value: string | null | undefined): string {
  if (!value) return 'No definida';
  if (type === 'state') return taskStateLabel(value);
  if (type === 'area') return getAreaLabel(value);
  if (type === 'priority' && /^\d$/.test(value)) return taskPriorityName(Number(value));
  // TAR-37 (requirement 793): the start date is a calendar day, shown as it is.
  if (type === 'startDate') {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
  }
  if (type === 'estimatedFinishDate') {
    const date = parseFinishDate(value);
    return date ? localDay(date) : value;
  }
  return value;
}

/**
 * «Actividad» of a task (requirement 134, TAR-33): comments and changes in one chronological list.
 */
export function ObjectiveHistoryList({
  objectiveActivity,
  objectiveId,
}: ObjectiveHistoryListProps) {
  const entries = [...objectiveActivity].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  /**
   * Resolves who last edited a comment among the authors the activity already brings. The api
   * sends no `editedByUser` (S-047): when the id of `editedBy` is not the author of any entry it
   * degrades to «(editado)» without a name instead of showing the raw id (S-048).
   */
  const resolveEditorName = (editedBy: string): string | null => {
    const match = objectiveActivity.find((entry) => entry.user.id === editedBy);
    return match?.user.name ?? null;
  };

  if (entries.length === 0) {
    return <p className={styles.empty}>Sin actividad registrada.</p>;
  }

  return (
    <ul className={styles.feed}>
      {entries.map((activity) =>
        activity.typeOfActivity === 'comment' ? (
          <li key={activity.id} className={styles.comment}>
            <ObjectiveComment
              authorName={activity.user.name}
              authorId={activity.user.id || ''}
              authorIdentityType={activity.user.identityType}
              date={activity.createdAt}
              content={activity.newValue}
              commentId={activity.id!}
              objectiveId={objectiveId}
              visibilityLevel={activity.visibilityLevel}
              editedAt={activity.editedAt}
              editedBy={activity.editedBy}
              editedByName={activity.editedBy ? resolveEditorName(activity.editedBy) : null}
            />
          </li>
        ) : (
          <li key={activity.id} className={styles.change}>
            <Avatar variant="person" name={activity.user.name} size="sm" />
            <span className={styles.changeText}>
              <b className={styles.author}>{activity.user.name}</b>{' '}
              <AutomatedIdentityBadge identityType={activity.user.identityType} />
              {' cambió '}
              <b className={styles.field}>
                {getObjectiveTypeOfActivity(activity.typeOfActivity).toLowerCase()}
              </b>
              {activity.typeOfActivity === 'description' ? null : (
                <>
                  {activity.previousValue ? (
                    <>
                      {' de '}
                      <span className={styles.previousValue}>
                        {activityValue(activity.typeOfActivity, activity.previousValue)}
                      </span>
                    </>
                  ) : null}
                  {' a '}
                  <span className={styles.newValue}>
                    {activityValue(activity.typeOfActivity, activity.newValue)}
                  </span>
                </>
              )}
            </span>
            <Tooltip content={formatDate(new Date(activity.createdAt))}>
              <span className={styles.when}>
                hace {calculateTimeSince(new Date(activity.createdAt))}
              </span>
            </Tooltip>
          </li>
        )
      )}
    </ul>
  );
}
