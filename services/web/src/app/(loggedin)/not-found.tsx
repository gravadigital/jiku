import { NotFoundContent } from '@/shared/components/layout/NotFoundContent';
import { StandaloneFrame } from './ShellFrame';

// ACC-21: `notFound()` from a screen of the shell (an id that does not exist) renders here, under
// the (loggedin) layout — Next keeps the layouts above it. StandaloneFrame takes the sidebar and
// the top bar out, so it looks like the 404 of an unknown address (app/not-found.tsx).
export default function NotFound() {
  return (
    <StandaloneFrame>
      <NotFoundContent />
    </StandaloneFrame>
  );
}
