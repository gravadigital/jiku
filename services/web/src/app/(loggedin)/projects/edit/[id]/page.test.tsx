import { describe, it, expect, vi } from 'vitest';
import EditProject from './page';

vi.mock('@/features/projects/components/ProjectForm', () => ({ ProjectForm: () => null }));

describe('EditProject page', () => {
  it('[PRY-11] renders the same project form in edit mode for that project', async () => {
    const element = await EditProject({ params: Promise.resolve({ id: '7' }) });
    expect(element.props).toEqual({ mode: 'edit', projectId: 7 });
  });
});
