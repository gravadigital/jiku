/* Components */
export { ClientDialog } from './components/ClientDialog';
export type { ClientDialogTarget } from './components/ClientDialog';
export { ClientListFilters } from './components/ClientListFilters/ClientListFilters';
export { ClientsBoard } from './components/ClientsBoard/ClientsBoard';
export { ClientsScreen } from './components/ClientsScreen';
export { ClientDetail } from './components/ClientDetail';

/* Hooks */
export {
  useClient,
  useClientFilters,
  useClientOpenRequirements,
  useClients,
  useCreateClient,
  useUpdateClient,
} from './hooks';

/* Services */
export {
  createClient,
  getClientById,
  getClientOpenRequirements,
  getClients,
  updateClient,
} from './services/clientsApi';

/* Types */
export type {
  Client,
  ClientFilters,
  CreateClientPayload,
  UpdateClientPayload,
} from './types/client.types';
