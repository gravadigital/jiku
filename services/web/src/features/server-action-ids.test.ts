import { describe, it, expect, vi, beforeEach } from 'vitest';
import { revokeShare } from '@/features/docs/services/sharesApi';
import { updateComment } from '@/features/objectives/services/commentsApi';
import { getRequirementWorkedHours } from '@/features/requirements/services/requirementsApi';
import {
  getPersonObjectives,
  deleteWorkedTime,
} from '@/features/worked-times/services/workedTimesApi';

const calls: string[] = [];
const record = (url: string) => {
  calls.push(url);
  return Promise.resolve({ data: {} });
};
vi.mock('@/lib/axios', () => ({
  apiClient: {
    get: vi.fn((url: string) => record(url)),
    post: vi.fn((url: string) => record(url)),
    patch: vi.fn((url: string) => record(url)),
    put: vi.fn((url: string) => record(url)),
    delete: vi.fn((url: string) => record(url)),
  },
}));

// The browser may call a Server Action with any value, whatever its TypeScript type says.
const hostile = (value: string) => value as unknown as number;

describe('Server Actions: the values the browser sends stay inside their api route', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('[634-AC-01] a "#" or "?" in an id stays in its own path segment', async () => {
    await updateComment(hostile('5#'), hostile('7?x'), { comment: 'c' } as never);
    await getRequirementWorkedHours(hostile('../clients?'));
    await deleteWorkedTime(hostile('1/../../persons'));
    await revokeShare('s#x');

    expect(calls).toEqual([
      '/objectives/5%23/comment/7%3Fx',
      expect.stringMatching(/^\/requirements\/\.\.%2Fclients%3F\/worked-hours/),
      '/worked-times/1%2F..%2F..%2Fpersons',
      '/docs/shares/s%23x',
    ]);
  });

  it('[634-AC-01] a query value cannot add parameters', async () => {
    await getPersonObjectives(hostile('3&personId=4'));
    expect(calls).toEqual(['/worked-times/person-objectives?personId=3%26personId%3D4']);
  });
});
