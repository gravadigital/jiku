import { describe, it, expect, vi } from 'vitest';
import ProjectDetailPage from './page';

vi.mock('@/features/projects/components/ProjectDetail', () => ({ ProjectDetail: () => null }));

describe('ProjectDetail page', () => {
  it('[PRY-13] renders the detail of that project in the team time zone', async () => {
    const element = await ProjectDetailPage({ params: Promise.resolve({ id: '12' }) });
    expect(element.props).toEqual({ projectId: 12, timeZone: 'America/Argentina/Buenos_Aires' });
  });
});
