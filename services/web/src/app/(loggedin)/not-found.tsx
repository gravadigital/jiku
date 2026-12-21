import { NotFoundContent } from '@/shared/components/layout/NotFoundContent';

// ACC-21: `notFound()` from a screen of the shell (an id that does not exist) keeps the shell.
export default function NotFound() {
  return <NotFoundContent />;
}
