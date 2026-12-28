/* Components */
export { ProjectListFilters } from './components/ProjectListFilters';
export { ProjectsBoard } from './components/ProjectsBoard';
export { ProjectDetail } from './components/ProjectDetail';
export { ProjectForm } from './components/ProjectForm';

/* Hooks */
export {
  useClients,
  useCreateProject,
  useDeleteProject,
  useProject,
  useProjectFilters,
  useProjects,
  useUpdateProject,
} from './hooks';

/* Services */
export { getClients } from './services/clientsApi';
export {
  createProject,
  deleteProject,
  getProjectById,
  getProjects,
  getProjectsObjectivesSummary,
  linkProjectAttachments,
  updateProject,
} from './services/projectsApi';
export type { ProjectObjectiveSummary } from './services/projectsApi';

/* Types */
export type {
  CreateProjectPayload,
  Project,
  ProjectFilters,
  ProjectStatus,
  ProjectType,
  UpdateProjectPayload,
} from './types/project.types';

/* Utils */
export {
  getStatusLabel,
  getTypeLabel,
  PROJECT_STATUS_LABELS,
  PROJECT_TYPE_LABELS,
} from './utils/projectHelpers';
export { ProjectObjectives } from './components/ProjectObjectives';
